// FlexCrew offline speech-to-text helper for macOS (SFSpeechRecognizer).
//
// Usage:
//   flexcrew-stt <audio.wav> [locale] [--allow-server]
//   flexcrew-stt --check [locale] [--allow-server]
//
// Prints exactly one JSON line: {"text": String, "onDevice": Bool, "error": String?}.
// By default recognition must run on device; if the locale has no on-device model the
// helper refuses rather than silently uploading audio to Apple. `--allow-server` opts in.
//
// The build script embeds Info.plist (NSSpeechRecognitionUsageDescription) into the
// binary's __TEXT,__info_plist section; without it macOS terminates the process when
// authorization is requested.

import Foundation
import Speech

struct OutputPayload: Encodable {
  let text: String
  let onDevice: Bool
  let error: String?
}

func emit(_ payload: OutputPayload, exitCode: Int32 = 0) -> Never {
  let encoder = JSONEncoder()
  if let data = try? encoder.encode(payload), let str = String(data: data, encoding: .utf8) {
    print(str)
  } else {
    print("{\"text\":\"\",\"onDevice\":false,\"error\":\"Failed to encode JSON\"}")
  }
  exit(exitCode)
}

// MARK: - Arguments

let rawArgs = Array(CommandLine.arguments.dropFirst())
let checkOnly = rawArgs.contains("--check")
let allowServer = rawArgs.contains("--allow-server")
let positional = rawArgs.filter { !$0.hasPrefix("--") }

/// Resolve the requested locale; empty or "auto" means the user's current locale.
func resolveLocaleId(_ raw: String?) -> String {
  guard let raw = raw?.trimmingCharacters(in: .whitespaces), !raw.isEmpty, raw != "auto" else {
    return Locale.current.identifier
  }
  return raw
}

let audioPath: String? = checkOnly ? nil : positional.first
let localeId = resolveLocaleId(checkOnly ? positional.first : (positional.count >= 2 ? positional[1] : nil))

/// Create the recognizer for the exact requested locale (no silent fallback to en-US).
/// Callbacks are delivered on a private queue because the main thread blocks on semaphores.
func makeRecognizer() -> SFSpeechRecognizer? {
  guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: localeId)) else { return nil }
  let queue = OperationQueue()
  queue.name = "flexcrew-stt.recognizer"
  queue.maxConcurrentOperationCount = 1
  recognizer.queue = queue
  return recognizer
}

/// Error emitted when only server-side recognition is possible and it was not allowed.
func onDeviceRequiredMessage() -> String {
  "On-device speech recognition is not available for \(localeId). Download the language in System Settings -> Keyboard -> Dictation, or allow server recognition."
}

// MARK: - Check mode

if checkOnly {
  guard let recognizer = makeRecognizer() else {
    emit(OutputPayload(text: "", onDevice: false, error: "Speech recognition does not support locale \(localeId)."), exitCode: 4)
  }
  let onDevice = recognizer.supportsOnDeviceRecognition
  if !recognizer.isAvailable {
    emit(OutputPayload(text: "", onDevice: onDevice, error: "Speech recognizer unavailable for \(localeId)."), exitCode: 4)
  }
  if !onDevice && !allowServer {
    emit(OutputPayload(text: "", onDevice: false, error: onDeviceRequiredMessage()), exitCode: 7)
  }
  emit(OutputPayload(text: "ready", onDevice: onDevice, error: nil))
}

// MARK: - Transcription

guard let filePath = audioPath else {
  emit(OutputPayload(text: "", onDevice: false, error: "Usage: flexcrew-stt <audio.wav> [locale] [--allow-server]"), exitCode: 2)
}
guard FileManager.default.fileExists(atPath: filePath) else {
  emit(OutputPayload(text: "", onDevice: false, error: "Audio file not found"), exitCode: 2)
}

var authStatus: SFSpeechRecognizerAuthorizationStatus = SFSpeechRecognizer.authorizationStatus()
if authStatus == .notDetermined {
  let authSemaphore = DispatchSemaphore(value: 0)
  SFSpeechRecognizer.requestAuthorization { status in
    authStatus = status
    authSemaphore.signal()
  }
  _ = authSemaphore.wait(timeout: .now() + 15)
}

guard authStatus == .authorized else {
  emit(
    OutputPayload(
      text: "",
      onDevice: false,
      error: "macOS Speech Recognition permission denied. Grant access in System Settings -> Privacy & Security -> Speech Recognition."
    ),
    exitCode: 3
  )
}

guard let recognizer = makeRecognizer() else {
  emit(OutputPayload(text: "", onDevice: false, error: "Speech recognition does not support locale \(localeId)."), exitCode: 4)
}
guard recognizer.isAvailable else {
  emit(OutputPayload(text: "", onDevice: false, error: "macOS Speech Recognizer is currently unavailable."), exitCode: 4)
}

let onDevice = recognizer.supportsOnDeviceRecognition
if !onDevice && !allowServer {
  emit(OutputPayload(text: "", onDevice: false, error: onDeviceRequiredMessage()), exitCode: 7)
}

let request = SFSpeechURLRecognitionRequest(url: URL(fileURLWithPath: filePath))
request.shouldReportPartialResults = false
// Enforce on-device processing whenever it is supported, so audio never leaves the Mac
// unless the caller explicitly allowed server recognition for an unsupported locale.
request.requiresOnDeviceRecognition = onDevice

/// Recognition outcome shared between the recognizer queue and the main thread.
final class RecognitionOutcome: @unchecked Sendable {
  private let lock = NSLock()
  private var text = ""
  private var failure: String?

  func update(text newText: String) { lock.lock(); text = newText; lock.unlock() }
  func fail(_ message: String) { lock.lock(); failure = message; lock.unlock() }
  func snapshot() -> (text: String, failure: String?) {
    lock.lock(); defer { lock.unlock() }
    return (text.trimmingCharacters(in: .whitespacesAndNewlines), failure)
  }
}

let outcome = RecognitionOutcome()
let done = DispatchSemaphore(value: 0)

let task = recognizer.recognitionTask(with: request) { result, error in
  if let result = result {
    outcome.update(text: result.bestTranscription.formattedString)
    if result.isFinal { done.signal() }
  } else if let error = error {
    outcome.fail(error.localizedDescription)
    done.signal()
  }
}

if done.wait(timeout: .now() + 25) == .timedOut {
  task.cancel()
  emit(OutputPayload(text: outcome.snapshot().text, onDevice: onDevice, error: "Speech recognition timed out."), exitCode: 5)
}

let final = outcome.snapshot()
if let err = final.failure, final.text.isEmpty {
  // "No speech detected" is a normal outcome on quiet segments; return empty text cleanly.
  if err.lowercased().contains("no speech") {
    emit(OutputPayload(text: "", onDevice: onDevice, error: nil))
  }
  emit(OutputPayload(text: "", onDevice: onDevice, error: err), exitCode: 6)
}

emit(OutputPayload(text: final.text, onDevice: onDevice, error: nil))
