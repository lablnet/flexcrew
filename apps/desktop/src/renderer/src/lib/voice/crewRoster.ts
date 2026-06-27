import type { CrewCharacterId } from '@flexcrew/core/services/voice/index.js';

export interface CrewCharacterPreset {
  id: CrewCharacterId;
  name: string;
  roleTag: string;
  description: string;
}

/** Curated built-in FlexCrew Desktop Crew companions (themed dynamically via CSS variables). */
export const CREW_ROSTER: CrewCharacterPreset[] = [
  {
    id: 'spark',
    name: 'Spark',
    roleTag: 'Minimal Orb',
    description: 'Sleek audio-reactive orb that pulses cleanly with your voice and agent status.',
  },
  {
    id: 'bolt',
    name: 'Bolt',
    roleTag: 'Builder Bot',
    description: 'Friendly little coding robot with expressive LED eyes and tool animations.',
  },
  {
    id: 'hoot',
    name: 'Hoot',
    roleTag: 'Research Owl',
    description: 'Curious owl companion that perks up while listening and reading workspaces.',
  },
  {
    id: 'sprout',
    name: 'Sprout',
    roleTag: 'Desktop Critter',
    description: 'Playful animated pet that bounces on completions and alerts on approvals.',
  },
  {
    id: 'custom',
    name: 'Custom Crew',
    roleTag: 'Your Avatar',
    description: 'Upload your own PNG, SVG, WebP, or GIF image with live mood & audio rings.',
  },
];

export const VOICE_PRESET_OPTIONS = [
  { id: 'alloy', label: 'Alloy (Balanced · OpenAI / Auto)' },
  { id: 'coral', label: 'Coral (Warm · OpenAI)' },
  { id: 'sage', label: 'Sage (Calm · OpenAI)' },
  { id: 'verse', label: 'Verse (Expressive · OpenAI)' },
  { id: 'ash', label: 'Ash (Clear · OpenAI)' },
  { id: 'Aoede', label: 'Aoede (Natural · Gemini Live)' },
  { id: 'Puck', label: 'Puck (Upbeat · Gemini Live)' },
  { id: 'Kore', label: 'Kore (Crisp · Gemini Live)' },
  { id: 'Charon', label: 'Charon (Deep · Gemini Live)' },
  { id: 'af_heart', label: 'Heart (Natural US Female · Kokoro Offline)' },
  { id: 'af_bella', label: 'Bella (Warm US Female · Kokoro Offline)' },
  { id: 'am_michael', label: 'Michael (Clear US Male · Kokoro Offline)' },
  { id: 'bf_emma', label: 'Emma (British Female · Kokoro Offline)' },
  { id: 'bm_george', label: 'George (British Male · Kokoro Offline)' },
] as const;
