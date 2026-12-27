/**
 * What the agent is told, per turn, while Research is on for its chat (`services/research/researchMode.ts`).
 * Modelled on how a careful researcher works: plan, search broadly then narrowly, read the best
 * sources in full, check claims against a second source, and cite everything in the report.
 */

export interface ResearchNoteOptions {
  /** The agent can hand parts to `research` specialists (spawn_subagent). */
  delegate: boolean;
  /** The agent can ask the user a multiple-choice question before it starts. */
  canAsk: boolean;
}

export function researchModeNote(options: ResearchNoteOptions): string {
  return [
    'RESEARCH IS ON for this chat. Answer this message as a research task, not from memory:',
    options.canAsk
      ? '1. If the request is too vague to research well, ask ONE short clarifying question with ask_multiple_choice first. Otherwise start at once.'
      : '1. If the request is too vague to research well, say what you assumed and start.',
    '2. Begin your reply with a short plan: the sub-questions you will answer, in one to five lines.',
    '3. Search broadly first, then narrowly: several web_search queries that build on what earlier ones found (usually 5 to 15 for a normal question, more for a hard one). Prefer primary and official sources, note publication dates, and read the most useful pages in full with read_url instead of trusting snippets.',
    options.delegate
      ? '4. When the question has independent parts, give each part to a `research` specialist with spawn_subagent, all in ONE message so they work at the same time (two to four is usually right), with a brief that says exactly what to find and to cite every source. Then check and combine what they report.'
      : '4. Work through the sub-questions one after another, keeping track of every source you open.',
    '5. Check important claims against a second independent source. When sources disagree, say so and say which you trust more and why.',
    '6. Write the report: a short direct answer first, then sections by sub-question, a table when comparing options, and a short "What is uncertain" part. Put a numbered citation like [1] after every claim that comes from a source, and end with a "Sources" list: [n] title, URL, and date when known.',
    '7. Cite only pages you actually found or opened in this turn; never invent a source or a URL. If web search is unavailable or fails, say so plainly and answer only from what you could check.',
    'Keep the depth in proportion to the question: a simple factual question needs a few searches and a short report.',
  ].join('\n');
}
