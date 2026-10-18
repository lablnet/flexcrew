//! FlexCrew offline speech-to-text helper for Linux.
//!
//! Usage: `flexcrew-stt <audio.wav> [locale]` or `flexcrew-stt --check`.
//! Delegates to whichever local engine is installed (whisper.cpp, Vosk, PocketSphinx)
//! and prints exactly one JSON line: `{"text": String, "onDevice": Bool, "error": String?}`.

use serde::Serialize;
use std::env;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{self, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

/// Upper bound for any single engine invocation so a wedged engine cannot hang the app.
const ENGINE_TIMEOUT: Duration = Duration::from_secs(45);

#[derive(Serialize)]
struct OutputPayload {
    text: String,
    #[serde(rename = "onDevice")]
    on_device: bool,
    error: Option<String>,
}

fn emit(payload: OutputPayload, exit_code: i32) -> ! {
    match serde_json::to_string(&payload) {
        Ok(json) => println!("{}", json),
        Err(_) => println!("{{\"text\":\"\",\"onDevice\":false,\"error\":\"Failed to encode JSON\"}}"),
    }
    process::exit(exit_code);
}

fn emit_text(text: String) -> ! {
    emit(OutputPayload { text, on_device: true, error: None }, 0)
}

fn find_in_path(names: &[&str]) -> Option<PathBuf> {
    let path_var = env::var_os("PATH")?;
    for dir in env::split_paths(&path_var) {
        for name in names {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

/// Whether a locale asks for English (or is unspecified, which whisper.cpp treats as auto).
fn is_english(locale: &str) -> bool {
    let primary = locale.split(['-', '_']).next().unwrap_or("").to_ascii_lowercase();
    primary == "en"
}

/// Whether a file name is a whisper.cpp GGML transcription model (not a VAD model).
fn is_transcription_model(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".bin") && lower.contains("ggml") && !lower.contains("silero") && !lower.contains("vad")
}

fn find_whisper_model(locale: &str) -> Option<PathBuf> {
    let home = env::var("HOME").unwrap_or_else(|_| "/root".to_string());
    let flexcrew_home = env::var("FLEXCREW_HOME").unwrap_or_else(|_| format!("{}/.flexcrew", home));
    let dirs = [
        format!("{}/models/voice", flexcrew_home),
        format!("{}/.cache/whisper", home),
        "/usr/local/share/whisper-cpp".to_string(),
        "/usr/share/whisper-cpp".to_string(),
    ];
    let english = is_english(locale);
    // English-only `.en` models are more accurate for English but cannot transcribe
    // other languages, so they are only eligible when English was requested.
    let preferred: &[&str] = if english {
        &["ggml-base.en.bin", "ggml-base.bin", "ggml-small.en.bin", "ggml-small.bin", "ggml-tiny.en.bin", "ggml-tiny.bin"]
    } else {
        &["ggml-base.bin", "ggml-small.bin", "ggml-tiny.bin"]
    };
    for dir in &dirs {
        let dir_path = Path::new(dir);
        if !dir_path.is_dir() {
            continue;
        }
        for file in preferred {
            let candidate = dir_path.join(file);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
        if let Ok(entries) = fs::read_dir(dir_path) {
            // Sort so the choice is deterministic regardless of directory order.
            let mut names: Vec<String> = entries
                .flatten()
                .filter(|entry| entry.path().is_file())
                .filter_map(|entry| entry.file_name().to_str().map(str::to_string))
                .filter(|name| is_transcription_model(name))
                .filter(|name| english || !name.to_ascii_lowercase().contains(".en."))
                .collect();
            names.sort();
            if let Some(name) = names.into_iter().next() {
                return Some(dir_path.join(name));
            }
        }
    }
    None
}

/// Outcome of a bounded child-process run.
struct EngineOutput {
    success: bool,
    stdout: String,
    stderr: String,
}

/// Run a command with piped output, killing it if it exceeds `timeout`.
/// Output pipes are drained on threads so a chatty engine cannot deadlock on a full pipe.
fn run_with_timeout(mut cmd: Command, timeout: Duration) -> Result<EngineOutput, String> {
    let mut child = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;

    let mut stdout_pipe = child.stdout.take().ok_or("missing stdout pipe")?;
    let mut stderr_pipe = child.stderr.take().ok_or("missing stderr pipe")?;
    let stdout_reader = thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = stdout_pipe.read_to_end(&mut buf);
        buf
    });
    let stderr_reader = thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = stderr_pipe.read_to_end(&mut buf);
        buf
    });

    let deadline = Instant::now() + timeout;
    let status = loop {
        match child.try_wait().map_err(|e| e.to_string())? {
            Some(status) => break status,
            None if Instant::now() >= deadline => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("speech engine timed out after {}s", timeout.as_secs()));
            }
            None => thread::sleep(Duration::from_millis(50)),
        }
    };

    let stdout = String::from_utf8_lossy(&stdout_reader.join().unwrap_or_default()).into_owned();
    let stderr = String::from_utf8_lossy(&stderr_reader.join().unwrap_or_default()).into_owned();
    Ok(EngineOutput { success: status.success(), stdout, stderr })
}

/// Map a BCP-47 locale onto the language codes `vosk-transcriber -l` understands.
/// Vosk names English models `en-us` / `en-in`, so the region must be kept for English.
fn vosk_language(locale: &str) -> String {
    let lower = locale.to_ascii_lowercase().replace('_', "-");
    let primary = lower.split('-').next().unwrap_or("").to_string();
    match primary.as_str() {
        "en" => if lower.starts_with("en-in") { "en-in".to_string() } else { "en-us".to_string() },
        "zh" => "cn".to_string(),
        "el" => "gr".to_string(),
        "vi" => "vn".to_string(),
        "tl" | "fil" => "ph".to_string(),
        "kk" => "kz".to_string(),
        _ => primary,
    }
}

/// Join the `t` (text) field of each PocketSphinx v5 JSON result line.
fn parse_pocketsphinx(stdout: &str) -> String {
    stdout
        .lines()
        .filter_map(|line| serde_json::from_str::<serde_json::Value>(line.trim()).ok())
        .filter_map(|value| value.get("t").and_then(|t| t.as_str()).map(str::trim).map(str::to_string))
        .filter(|text| !text.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let check_only = args.iter().any(|a| a == "--check");
    let positional: Vec<&String> = args.iter().skip(1).filter(|a| !a.starts_with("--")).collect();

    let locale = if check_only {
        positional.first().map(|s| s.as_str()).unwrap_or("auto")
    } else {
        positional.get(1).map(|s| s.as_str()).unwrap_or("auto")
    };
    let locale = if locale.trim().is_empty() { "auto" } else { locale.trim() };

    let whisper_bin = find_in_path(&["whisper-cli", "whisper-cpp"]);
    let whisper_model = find_whisper_model(locale);
    let vosk_bin = find_in_path(&["vosk-transcriber"]);
    let pocketsphinx_bin = find_in_path(&["pocketsphinx"]);

    if check_only {
        let available = (whisper_bin.is_some() && whisper_model.is_some())
            || vosk_bin.is_some()
            || pocketsphinx_bin.is_some();
        emit(
            OutputPayload {
                text: if available { "ready".to_string() } else { String::new() },
                on_device: available,
                error: if available {
                    None
                } else {
                    Some("No system speech engine found on Linux (install vosk-transcriber/whisper-cpp or download Offline Whisper in FlexCrew Settings).".to_string())
                },
            },
            0,
        );
    }

    let Some(wav_path) = positional.first().map(|s| s.as_str()) else {
        emit(
            OutputPayload {
                text: String::new(),
                on_device: false,
                error: Some("Usage: flexcrew-stt <audio.wav> [locale]".to_string()),
            },
            2,
        );
    };

    if !Path::new(wav_path).is_file() {
        emit(
            OutputPayload { text: String::new(), on_device: false, error: Some("Audio file not found".to_string()) },
            2,
        );
    }

    let mut last_error: Option<String> = None;

    // 1. whisper-cli / whisper-cpp with a local GGML model.
    if let (Some(bin), Some(model)) = (whisper_bin, whisper_model) {
        let mut cmd = Command::new(bin);
        cmd.arg("-m").arg(model).arg("-f").arg(wav_path).arg("--no-timestamps").arg("-nt");
        // whisper.cpp defaults to English; pass `auto` explicitly for language detection.
        let lang = if locale == "auto" { "auto" } else { locale.split(['-', '_']).next().unwrap_or("auto") };
        cmd.arg("-l").arg(lang);
        match run_with_timeout(cmd, ENGINE_TIMEOUT) {
            Ok(out) if out.success => {
                let text = out.stdout.lines().map(str::trim).filter(|l| !l.is_empty()).collect::<Vec<_>>().join(" ");
                emit_text(text);
            }
            Ok(out) => {
                let err = out.stderr.trim().to_string();
                last_error = Some(if err.is_empty() { "whisper-cli failed".to_string() } else { err });
            }
            Err(e) => last_error = Some(e),
        }
    }

    // 2. vosk-transcriber.
    if let Some(bin) = vosk_bin {
        let mut cmd = Command::new(bin);
        cmd.arg("-i").arg(wav_path);
        if locale != "auto" {
            cmd.arg("-l").arg(vosk_language(locale));
        }
        match run_with_timeout(cmd, ENGINE_TIMEOUT) {
            Ok(out) if out.success => emit_text(out.stdout.trim().to_string()),
            Ok(out) => last_error = Some(format!("vosk-transcriber failed: {}", out.stderr.trim())),
            Err(e) => last_error = Some(e),
        }
    }

    // 3. PocketSphinx v5 single-file recognition (JSON lines on stdout). Its bundled
    //    acoustic model is US English only, so it is skipped for other languages.
    if let Some(bin) = pocketsphinx_bin {
        if locale == "auto" || is_english(locale) {
            let safe_wav = fs::canonicalize(wav_path)
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|_| wav_path.to_string());
            let mut cmd = Command::new(bin);
            cmd.args(["single", &safe_wav]);
            match run_with_timeout(cmd, ENGINE_TIMEOUT) {
                Ok(out) if out.success => emit_text(parse_pocketsphinx(&out.stdout)),
                Ok(out) => last_error = Some(format!("pocketsphinx failed: {}", out.stderr.trim())),
                Err(e) => last_error = Some(e),
            }
        }
    }

    emit(
        OutputPayload {
            text: String::new(),
            on_device: false,
            error: Some(last_error.unwrap_or_else(|| {
                "No Linux offline speech engine available. Download Whisper Tiny in FlexCrew Settings -> Voice & Crews.".to_string()
            })),
        },
        4,
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_pocketsphinx_json_lines() {
        let out = "{\"b\":0.0,\"d\":1.2,\"p\":1.0,\"t\":\"hello world\",\"w\":[]}\n{\"b\":1.3,\"t\":\" again \"}\nnot json\n";
        assert_eq!(parse_pocketsphinx(out), "hello world again");
    }

    #[test]
    fn maps_vosk_languages() {
        assert_eq!(vosk_language("en-US"), "en-us");
        assert_eq!(vosk_language("en"), "en-us");
        assert_eq!(vosk_language("en-IN"), "en-in");
        assert_eq!(vosk_language("fr-FR"), "fr");
        assert_eq!(vosk_language("zh-CN"), "cn");
    }

    #[test]
    fn excludes_vad_models() {
        assert!(is_transcription_model("ggml-base.bin"));
        assert!(!is_transcription_model("ggml-silero-v5.1.2.bin"));
        assert!(!is_transcription_model("ggml-vad.bin"));
    }
}
