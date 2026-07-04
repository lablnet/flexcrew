/** Instruction for transcribing a dictation clip with a general chat model (Gemini dictation). */
export function buildTranscriptionPrompt(language?: string): string {
  const langHint = language?.trim() && language !== 'auto' ? ` Language hint: ${language.trim()}.` : '';
  return `Transcribe this spoken audio verbatim. Return ONLY the exact spoken words with natural punctuation—no quotes, no timestamps, no explanations. If the audio is silent or unintelligible noise, return an empty string.${langHint}`;
}
