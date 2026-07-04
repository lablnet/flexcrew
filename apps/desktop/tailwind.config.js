import preset from '../../packages/ui/tailwind-preset.js';

/** @type {import('tailwindcss').Config} */
export default {
  presets: [preset],
  // The shared design system's components use the same utilities, so scan its source too.
  content: ['./src/renderer/src/**/*.{ts,tsx,html}', '../../packages/ui/src/**/*.{ts,tsx}'],
};
