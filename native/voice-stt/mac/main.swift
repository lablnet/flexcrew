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

let args = CommandLine.arguments
if args.contains("--check") {
  let locale = Locale(identifier: "en-US")
  let rec = SFSpeechRecognizer(locale: locale)
  let available = rec?.isAvailable ?? false
  let onDevice = rec?.supportsOnDeviceRecognition ?? false
  emit(OutputPayload(text: available ? "ready" : "", onDevice: onDevice, error: available ? nil : "Speech recognizer unavailable"))
}

guard args.count >= 2 else {
  emit(OutputPayload(text: "", onDevice: false, error: "Usage: flexcrew-stt <audio.wav> [locale]"), exitCode: 2)
}

let filePath = args[1]
let localeId = (args.count >= 3 && !args[2].isEmpty && args[2] != "auto") ? args[2] : Locale.current.identifier
let audioURL = URL(fileURLWithPath: filePath)

guard FileManager.default.fileExists(atPath: filePath) else {
  emit(OutputPayload(text: "", onDevice: false, error: "Audio file not found"), exitCode: 2)
}

let authSemaphore = DispatchSemaphore(value: 0)
var authStatus: SFSpeechRecognizerAuthorizationStatus = SFSpeechRecognizer.authorizationStatus()
if authStatus == .notDetermined {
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

guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: localeId)) ?? SFSpeechRecognizer(locale: Locale(identifier: "en-US")),
      recognizer.isAvailable else {
  emit(OutputPayload(text: "", onDevice: false, error: "macOS Speech Recognizer is currently unavailable."), exitCode: 4)
}

let request = SFSpeechURLRecognitionRequest(url: audioURL)
request.shouldReportPartialResults = false
let preferOnDevice = recognizer.supportsOnDeviceRecognition
if preferOnDevice {
  request.requiresOnDeviceRecognition = true
}

let done = DispatchSemaphore(value: 0)
var finalText = ""
var failureMessage: String?

let task = recognizer.recognitionTask(with: request) { result, error in
  if let result = result {
    finalText = result.bestTranscription.formattedString
    if result.isFinal {
      done.signal()
    }
  } else if let error = error {
    failureMessage = error.localizedDescription
    done.signal()
  }
}

if done.wait(timeout: .now() + 25) == .timedOut {
  task.cancel()
  emit(OutputPayload(text: finalText.trimmingCharacters(in: .whitespacesAndNewlines), onDevice: preferOnDevice, error: "Speech recognition timed out."), exitCode: 5)
}

if let err = failureMessage, finalText.isEmpty {
  // No speech detected is a normal outcome on quiet segments; return empty text cleanly.
  if err.lowercased().contains("no speech") {
    emit(OutputPayload(text: "", onDevice: preferOnDevice, error: nil), exitCode: 0)
  }
  emit(OutputPayload(text: "", onDevice: preferOnDevice, error: err), exitCode: 6)
}

emit(OutputPayload(text: finalText.trimmingCharacters(in: .whitespacesAndNewlines), onDevice: preferOnDevice, error: nil), exitCode: 0)
