using System.Globalization;
using System.Speech.Recognition;
using System.Text.Json;

namespace FlexCrewSttHelper;

internal sealed record OutputPayload(string text, bool onDevice, string? error);

internal static class Program
{
    private static void Emit(OutputPayload payload, int exitCode = 0)
    {
        Console.WriteLine(JsonSerializer.Serialize(payload));
        Console.Out.Flush();
        Environment.Exit(exitCode);
    }

    public static void Main(string[] args)
    {
        if (args.Contains("--check"))
        {
            try
            {
                var recognizers = SpeechRecognitionEngine.InstalledRecognizers();
                bool available = recognizers.Count > 0;
                Emit(new OutputPayload(
                    text: available ? "ready" : "",
                    onDevice: available,
                    error: available ? null : "No Windows offline speech recognizers are installed. Add a Speech language pack in Windows Settings -> Time & Language -> Speech."
                ));
            }
            catch (Exception ex)
            {
                Emit(new OutputPayload("", false, ex.Message), 1);
            }
        }

        // Positional arguments only; flags (e.g. --allow-server) are accepted and ignored here
        // because System.Speech never uses a server.
        var positional = args.Where(a => !a.StartsWith("--", StringComparison.Ordinal)).ToArray();
        if (positional.Length < 1)
        {
            Emit(new OutputPayload("", false, "Usage: flexcrew-stt <audio.wav> [locale]"), 2);
            return;
        }

        string filePath = positional[0];
        string? localeArg = positional.Length >= 2 && !string.IsNullOrWhiteSpace(positional[1]) && positional[1] != "auto"
            ? positional[1].Trim()
            : null;

        if (!File.Exists(filePath))
        {
            Emit(new OutputPayload("", false, "Audio file not found"), 2);
            return;
        }

        // System.Speech always recognizes locally; onDevice is reported true only once a
        // local engine was actually created, so setup failures do not claim on-device use.
        bool engineCreated = false;
        try
        {
            SpeechRecognitionEngine? engine = null;
            if (!string.IsNullOrEmpty(localeArg))
            {
                try
                {
                    var culture = new CultureInfo(localeArg);
                    var match = SpeechRecognitionEngine.InstalledRecognizers()
                        .FirstOrDefault(r => string.Equals(r.Culture.Name, culture.Name, StringComparison.OrdinalIgnoreCase)
                                          || string.Equals(r.Culture.TwoLetterISOLanguageName, culture.TwoLetterISOLanguageName, StringComparison.OrdinalIgnoreCase));
                    if (match != null)
                    {
                        engine = new SpeechRecognitionEngine(match.Id);
                    }
                }
                catch (CultureNotFoundException)
                {
                    // Unknown locale tag: fall back to the default installed recognizer below.
                }
            }

            if (engine == null)
            {
                var first = SpeechRecognitionEngine.InstalledRecognizers().FirstOrDefault();
                if (first == null)
                {
                    Emit(new OutputPayload(
                        text: "",
                        onDevice: false,
                        error: "Windows Speech Recognition language pack is not installed. Enable Speech in Windows Settings -> Time & Language -> Speech, or download Whisper in FlexCrew Settings."
                    ), 4);
                    return;
                }
                engine = new SpeechRecognitionEngine(first.Id);
            }
            engineCreated = true;

            using (engine)
            {
                engine.LoadGrammar(new DictationGrammar());
                engine.SetInputToWaveFile(filePath);

                // Recognize() returns null both at end of input and on a rejected phrase, so
                // a synchronous loop can stop early. Asynchronous multi-phrase recognition
                // keeps going past rejected phrases and completes only when the stream ends.
                var parts = new List<string>();
                var completed = new ManualResetEventSlim(false);
                Exception? failure = null;
                engine.SpeechRecognized += (_, e) =>
                {
                    if (!string.IsNullOrWhiteSpace(e.Result?.Text))
                    {
                        lock (parts) parts.Add(e.Result.Text.Trim());
                    }
                };
                engine.RecognizeCompleted += (_, e) =>
                {
                    if (e.Error != null) failure = e.Error;
                    completed.Set();
                };

                engine.RecognizeAsync(RecognizeMode.Multiple);
                if (!completed.Wait(TimeSpan.FromSeconds(60)))
                {
                    engine.RecognizeAsyncCancel();
                    string partial;
                    lock (parts) partial = string.Join(" ", parts).Trim();
                    Emit(new OutputPayload(partial, true, "Speech recognition timed out."), 5);
                    return;
                }
                if (failure != null)
                {
                    Emit(new OutputPayload("", true, failure.Message), 6);
                    return;
                }

                string finalText;
                lock (parts) finalText = string.Join(" ", parts).Trim();
                Emit(new OutputPayload(finalText, true, null), 0);
            }
        }
        catch (Exception ex)
        {
            Emit(new OutputPayload("", engineCreated, ex.Message), 6);
        }
    }
}
