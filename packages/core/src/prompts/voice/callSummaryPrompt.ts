/** Prompt for the note added to the chat when a voice call ends (rules live in `services/voice/callSummary.ts`). */

/** Instruction for a one-shot model answer that turns a formatted transcript into the note body. */
export function buildCallSummaryPrompt(transcript: string): string {
  return [
    'A voice call between the user ("You") and FlexCrew just ended. Write a SHORT markdown note about it for the chat.',
    '',
    'Use exactly these sections, in this order, each as a bold label on its own line:',
    '**Summary** — 2 to 4 bullets on what was discussed.',
    '**Decisions** — bullets for anything that was decided or agreed.',
    '**Follow-ups** — tasks still to do, each as "- [ ] task".',
    '',
    'Rules:',
    '- Leave out Decisions or Follow-ups entirely when there are none.',
    '- Write in the same language the call was held in.',
    '- Only use facts from the transcript; never invent names, numbers, dates or tasks.',
    '- No preamble, no closing remarks, no title — start directly with **Summary**.',
    '- "Action:" lines are things FlexCrew did during the call; mention them only if they matter.',
    '',
    'Transcript:',
    '"""',
    transcript,
    '"""',
  ].join('\n');
}
