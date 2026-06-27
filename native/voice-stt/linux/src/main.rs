use serde::Serialize;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{self, Command};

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

fn find_whisper_model() -> Option<PathBuf> {
    let home = env::var("HOME").unwrap_or_else(|_| "/root".to_string());
    let flexcrew_home = env::var("FLEXCREW_HOME").unwrap_or_else(|_| format!("{}/.flexcrew", home));
    let dirs = [
        format!("{}/models/voice", flexcrew_home),
        format!("{}/.cache/whisper", home),
        "/usr/local/share/whisper-cpp".to_string(),
        "/usr/share/whisper-cpp".to_string(),
    ];
    let preferred = [
        "ggml-base.en.bin",
        "ggml-base.bin",
        "ggml-small.en.bin",
        "ggml-small.bin",
        "ggml-tiny.en.bin",
        "ggml-tiny.bin",
    ];
    for dir in &dirs {
        let dir_path = Path::new(dir);
        if !dir_path.is_dir() {
            continue;
        }
        for file in &preferred {
            let candidate = dir_path.join(file);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
        if let Ok(entries) = fs::read_dir(dir_path) {
            for entry in entries.flatten() {
                let p = entry.path();
                if let Some(name) = p.file_name().and_then(|s| s.to_str()) {
                    if name.ends_with(".bin") && name.contains("ggml") {
                        return Some(p);
                    }
                }
            }
        }
    }
    None
}

fn main() {
    let args: Vec<String> = env::args().collect();

    let whisper_bin = find_in_path(&["whisper-cli", "whisper-cpp"]);
    let whisper_model = find_whisper_model();
    let vosk_bin = find_in_path(&["vosk-transcriber"]);
    let pocketsphinx_bin = find_in_path(&["pocketsphinx"]);

    if args.iter().any(|a| a == "--check") {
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

    if args.len() < 2 {
        emit(
            OutputPayload {
                text: String::new(),
                on_device: false,
                error: Some("Usage: flexcrew-stt <audio.wav> [locale]".to_string()),
            },
            2,
        );
    }

    let wav_path = &args[1];
    let locale = args.get(2).map(|s| s.as_str()).unwrap_or("auto");

    if !Path::new(wav_path).is_file() {
        emit(
            OutputPayload {
                text: String::new(),
                on_device: false,
                error: Some("Audio file not found".to_string()),
            },
            2,
        );
    }

    // 1. Try whisper-cli / whisper-cpp with a local GGML model
    if let (Some(bin), Some(model)) = (whisper_bin, whisper_model) {
        let mut cmd = Command::new(bin);
        cmd.arg("-m")
            .arg(model)
            .arg("-f")
            .arg(wav_path)
            .arg("--no-timestamps")
            .arg("-nt");
        if !locale.is_empty() && locale != "auto" {
            let lang = locale.split('-').next().unwrap_or(locale);
            cmd.arg("-l").arg(lang);
        }
        match cmd.output() {
            Ok(out) if out.status.success() => {
                let raw = String::from_utf8_lossy(&out.stdout);
                let text = raw
                    .lines()
                    .map(|l| l.trim())
                    .filter(|l| !l.is_empty())
                    .collect::<Vec<_>>()
                    .join(" ");
                emit(
                    OutputPayload {
                        text,
                        on_device: true,
                        error: None,
                    },
                    0,
                );
            }
            Ok(out) => {
                let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
                emit(
                    OutputPayload {
                        text: String::new(),
                        on_device: true,
                        error: Some(if err.is_empty() { "whisper-cli failed".to_string() } else { err }),
                    },
                    6,
                );
            }
            Err(e) => {
                emit(
                    OutputPayload {
                        text: String::new(),
                        on_device: false,
                        error: Some(e.to_string()),
                    },
                    6,
                );
            }
        }
    }

    // 2. Try vosk-transcriber
    if let Some(bin) = vosk_bin {
        let mut cmd = Command::new(bin);
        cmd.arg("-i").arg(wav_path);
        if !locale.is_empty() && locale != "auto" {
            let lang = locale.split('-').next().unwrap_or(locale);
            cmd.arg("-l").arg(lang);
        }
        if let Ok(out) = cmd.output() {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
                emit(
                    OutputPayload {
                        text,
                        on_device: true,
                        error: None,
                    },
                    0,
                );
            }
        }
    }

    // 3. Try pocketsphinx single-file recognition
    if let Some(bin) = pocketsphinx_bin {
        if let Ok(out) = Command::new(bin).args(["single", wav_path]).output() {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
                emit(
                    OutputPayload {
                        text,
                        on_device: true,
                        error: None,
                    },
                    0,
                );
            }
        }
    }

    emit(
        OutputPayload {
            text: String::new(),
            on_device: false,
            error: Some(
                "No Linux offline speech engine available. Download Whisper Tiny in FlexCrew Settings -> Voice & Crews."
                    .to_string(),
            ),
        },
        4,
    );
}
