/** Record-a-skill types shared by the main process, preload and renderer. */
export type SkillRecorderPhase = 'idle' | 'recording' | 'drafting';

export interface SkillRecorderView {
  phase: SkillRecorderPhase;
  elapsedMs: number;
  frames: number;
  notes: number;
  currentApp: string | null;
  truncated: boolean;
}

export type SkillRecorderStart =
  | { ok: true }
  | { ok: false; reason: 'busy' | 'unavailable' | 'permission'; message: string };

export interface SkillRecorderDraft {
  name: string;
  description: string;
  /** The whole SKILL.md text. */
  content: string;
}

export type SkillRecorderResult =
  | { ok: true; draft: SkillRecorderDraft; usedImages: boolean }
  | { ok: false; message: string };

export type SkillRecorderSave =
  | { saved: true; path: string }
  | { saved: false; reason: 'invalid' | 'exists' | 'error'; message: string };
