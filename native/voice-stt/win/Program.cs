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

        if (args.Length < 1)
        {
            Emit(new OutputPayload("", false, "Usage: flexcrew-stt <audio.wav> [locale]"), 2);
            return;
        }

        string filePath = args[0];
        string? localeArg = args.Length >= 2 && !string.IsNullOrWhiteSpace(args[1]) && args[1] != "auto"
            ? args[1].Trim()
            : null;

        if (!File.Exists(filePath))
        {
            Emit(new OutputPayload("", false, "Audio file not found"), 2);
            return;
        }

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
                catch
                {
                    // Fall back to default installed recognizer below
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

            using (engine)
            {
                engine.LoadGrammar(new DictationGrammar());
                engine.SetInputToWaveFile(filePath);

                var parts = new List<string>();
                while (true)
                {
                    RecognitionResult? result = engine.Recognize(TimeSpan.FromSeconds(20));
                    if (result == null) break;
                    if (!string.IsNullOrWhiteSpace(result.Text))
                    {
                        parts.Add(result.Text.Trim());
                    }
                }

                string finalText = string.Join(" ", parts).Trim();
                Emit(new OutputPayload(finalText, true, null), 0);
            }
        }
        catch (Exception ex)
        {
            Emit(new OutputPayload("", true, ex.Message), 6);
        }
    }
}
