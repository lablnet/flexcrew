/**
 * "Code it" handoff: packages a finished design for the Code agent.
 *
 * The package is a folder inside the code workspace holding the canvas document, the interactive
 * prototype, the design conversation and a brief (instructions, conversation summary, how to read the
 * files). The files are attached to a short first message of the new code chat, so the user sees one
 * line and the agent still receives everything. Hosts (desktop, web) only supply the design document,
 * the transcript and the target folder; the wording and file layout live here.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { DesignDocument } from '../../types/design.js';
import { extractTextContent } from '../../utils/messageContent.js';
import { buildPrototypeHtml } from './designHtml.js';
import { DESIGN_ANIMATION_PRESETS, summarizeMotion } from './designMotion.js';

/** The part of a saved chat message the handoff reads (satisfied by LangChain messages). */
export interface SavedMessage {
  getType(): string;
  content: unknown;
}

export interface HandoffMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface DesignHandoffInput {
  doc: DesignDocument;
  /** Stable name of the design chat (e.g. `design-2026-11-21-17-35`). */
  sessionName: string;
  /** Display title of the design chat, when it has one. */
  sessionTitle?: string | null;
  transcript: HandoffMessage[];
}

export interface DesignHandoffPackage {
  dir: string;
  designJson: string;
  prototypeHtml: string;
  conversation: string;
  brief: string;
  /** Short first message for the code chat (the details travel in the attached files). */
  message: string;
  /** Files to attach to that message, brief first. */
  attachments: string[];
}

/** Folder that holds handoff packages inside a code workspace. */
export const HANDOFF_ROOT = path.join('.flexcrew', 'design-handoff');
const MAX_TRANSCRIPT_CHARS = 60_000;

/** Frameworks offered by the question the Code agent asks first. */
export const HANDOFF_FRAMEWORKS = ['React', 'Vue', 'Angular', 'Svelte', 'Plain HTML/CSS/JS'] as const;

function slug(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_');
}

/** Absolute directory of the package for one design chat. */
export function designHandoffDir(workspaceRoot: string, sessionName: string): string {
  return path.join(path.resolve(workspaceRoot), HANDOFF_ROOT, slug(sessionName));
}

/** Human and assistant text of a saved chat; tool calls, tool results and hidden reasoning are dropped. */
export function transcriptFromMessages(messages: SavedMessage[]): HandoffMessage[] {
  const out: HandoffMessage[] = [];
  for (const m of messages) {
    const type = m.getType();
    if (type !== 'human' && type !== 'ai') continue;
    const text = extractTextContent(m.content).trim();
    if (text) out.push({ role: type === 'human' ? 'user' : 'assistant', text });
  }
  return out;
}

/** Keeps the opening request and the most recent turns when the conversation is very long. */
export function renderConversationMarkdown(transcript: HandoffMessage[], limit = MAX_TRANSCRIPT_CHARS): string {
  const blocks = transcript
    .filter((m) => m.text.trim())
    .map((m) => `### ${m.role === 'user' ? 'User' : 'Design agent'}\n\n${m.text.trim()}`);
  let total = 0;
  const kept: string[] = [];
  for (let i = blocks.length - 1; i >= 0; i--) {
    total += blocks[i].length;
    if (total > limit && i > 0) break;
    kept.unshift(blocks[i]);
  }
  const omitted = blocks.length - kept.length;
  const head = omitted > 0 && blocks.length > 0 ? [blocks[0], `_… ${omitted} earlier message(s) omitted …_`] : [];
  const body = omitted > 0 ? [...head, ...kept.slice(1)] : kept;
  return `# Design conversation\n\n${body.join('\n\n')}\n`;
}

function describeDesign(doc: DesignDocument): string {
  const elements = doc.artboards.flatMap((a) => a.elements);
  const { animated, interactive, states } = summarizeMotion(elements);
  const screens = doc.artboards.map((a) => `- \`${a.id}\` — ${a.name} (${a.width}×${a.height})`).join('\n');
  return [
    `Design: **${doc.name}** — ${doc.artboards.length} screen(s), ${elements.length} layer(s)`,
    `Prototype: ${interactive} clickable element(s), ${states} with hover/pressed states, ${animated} animated element(s)`,
    `Start screen: \`${doc.startArtboardId ?? doc.artboards[0]?.id ?? ''}\``,
    '',
    'Screens:',
    screens,
  ].join('\n');
}

const SUMMARY_ITEM_CHARS = 400;
const SUMMARY_FINAL_CHARS = 1500;
const SUMMARY_MAX_REQUESTS = 12;

function clip(text: string, limit: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > limit ? `${flat.slice(0, limit)}…` : flat;
}

/**
 * Deterministic digest of the design chat (no model call): what the user asked for, in order, and
 * the design agent's closing notes. The full text stays in conversation.md.
 */
export function summarizeConversation(transcript: HandoffMessage[]): string {
  const requests = transcript.filter((m) => m.role === 'user' && m.text.trim());
  const lastReply = [...transcript].reverse().find((m) => m.role === 'assistant' && m.text.trim());
  const shown = requests.length > SUMMARY_MAX_REQUESTS ? [requests[0], ...requests.slice(-(SUMMARY_MAX_REQUESTS - 1))] : requests;
  const lines = ['### What the user asked for', ...shown.map((m, i) => `${i + 1}. ${clip(m.text, SUMMARY_ITEM_CHARS)}`)];
  if (requests.length > shown.length) lines.push(`_(${requests.length - shown.length} middle request(s) omitted — see conversation.md)_`);
  if (lastReply) lines.push('', '### Design agent\'s closing notes', clip(lastReply.text, SUMMARY_FINAL_CHARS));
  return lines.join('\n');
}

/** Instructions for the Code agent plus everything needed to read the other files. */
function buildBrief(input: DesignHandoffInput): string {
  return `# Design handoff brief

## Your task (Code agent)
Build the app from this finished design. Do this in order:
1. Read this brief, then \`design.json\` and, if needed, \`conversation.md\` (full chat). Open \`prototype.html\` only to check behavior; it is large.
2. Before writing code, call ask_multiple_choice ONCE to ask which framework to use. Offer: ${HANDOFF_FRAMEWORKS.join(', ')} (the user may also pick Other). Do not assume one.
3. Implement every screen as real, responsive components in the chosen framework, matching the design's spacing, colors, typography and copy. Use the project's existing setup if the workspace already has one; otherwise scaffold a new app.
4. Reproduce the prototype: navigation between screens (routing) with the declared transitions, hover/pressed states, and all animations (CSS keyframes from the design).
5. Run the app or build, fix errors, and tell the user how to start it. Summarize any design details you had to interpret.

## Design overview
${describeDesign(input.doc)}

## Conversation summary
${summarizeConversation(input.transcript)}

## Files in this folder (also attached to the message, possibly truncated there — read the full files from disk)
- \`design.json\` — the full canvas document (source of truth for layout, colors, text, prototype links and animations)
- \`prototype.html\` — self-contained interactive prototype; open it in a browser (press H to highlight clickable areas)
- \`conversation.md\` — the design chat: requirements and decisions

## Reading design.json
- \`artboards[]\` are screens. \`width\`/\`height\` is the device size; \`background\` its fill.
- Elements are absolutely positioned in px. \`x\`/\`y\` are relative to the parent frame (\`parentId\`) or the artboard. Rebuild the hierarchy from \`parentId\`.
- Treat the coordinates as a visual spec, not literal CSS: implement real responsive layout (flex/grid, gaps, padding) that reproduces the spacing you see. Elements without \`allowOverlap\` never overlap.
- \`type\`: frame/group (containers), text, button, input, card, navbar, image, icon, ellipse, rectangle, line/divider.
- Text: \`text\`, \`fontSize\`, \`fontWeight\`, \`fontFamily\`, \`color\`, \`textAlign\`, \`lineHeight\`. Surfaces: \`fill\`, \`stroke\`, \`strokeWidth\`, \`borderRadius\`, \`shadow\`, \`opacity\`.
- Extract repeated colors, radii and font sizes into design tokens (CSS variables / theme).

## Prototype behavior to implement
- \`interactions[]\` on an element: \`{ trigger: "click", action: "navigate" | "back" | "open-url", targetArtboardId, transition, durationMs }\`. \`navigate\` means routing to that screen (one route per artboard; \`startArtboardId\` is the home route); \`back\` pops the history.
- \`transition\`: instant, dissolve, slide-left/right/up/down — implement as route/page transitions.
- \`hover\` / \`pressed\`: style overrides (fill, color, stroke, opacity, scale, translateY, shadow) for :hover / :active, with a ~140ms transition.
- \`animation\`: \`{ preset | keyframes[], durationMs, delayMs, easing, iterations }\`. Presets (${DESIGN_ANIMATION_PRESETS.join(', ')}) are CSS keyframe animations; entrances play once on mount, pulse/float/bounce/spin/wiggle loop. Keyframes use \`offset\` (0–100%), \`opacity\`, \`x\`/\`y\` (px translate), \`scale\`, \`rotate\` (deg). \`prototype.html\` contains the exact generated CSS keyframes — copy them. Respect \`prefers-reduced-motion\`.
`;
}

/** One-line first message of the code chat. The brief (attached) holds the real instructions. */
export function buildHandoffMessage(input: DesignHandoffInput): string {
  const title = input.sessionTitle?.trim() || input.doc.name;
  return `Build the app from my design "${title}". The brief, design canvas, prototype and design conversation are attached — read brief.md first, then ask me which framework to use before writing any code.`;
}

/** Writes the package into `<workspaceRoot>/.flexcrew/design-handoff/<session>/` and returns its paths, the first message and the files to attach. */
export function writeDesignHandoff(input: DesignHandoffInput, workspaceRoot: string): DesignHandoffPackage {
  if (!input.doc.artboards.length) throw new Error('This design has no screens yet. Ask the design agent to build something first.');
  const dir = designHandoffDir(workspaceRoot, input.sessionName);
  fs.mkdirSync(dir, { recursive: true });
  const paths = {
    dir,
    designJson: path.join(dir, 'design.json'),
    prototypeHtml: path.join(dir, 'prototype.html'),
    conversation: path.join(dir, 'conversation.md'),
    brief: path.join(dir, 'brief.md'),
  };
  fs.writeFileSync(paths.designJson, JSON.stringify(input.doc, null, 2));
  fs.writeFileSync(paths.prototypeHtml, buildPrototypeHtml(input.doc));
  fs.writeFileSync(paths.conversation, renderConversationMarkdown(input.transcript));
  fs.writeFileSync(paths.brief, buildBrief(input));
  return {
    ...paths,
    message: buildHandoffMessage(input),
    attachments: [paths.brief, paths.designJson, paths.conversation, paths.prototypeHtml],
  };
}
