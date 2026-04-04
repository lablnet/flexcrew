export interface ThemeColors {
  primary: string;
  secondary: string;
  accent: string;
  error: string;
  success: string;
  warning: string;
}

export const THEMES: Record<string, ThemeColors> = {
  classic: {
    primary: 'cyan',
    secondary: 'yellow',
    accent: 'blue',
    error: 'red',
    success: 'green',
    warning: 'yellow'
  },
  emerald: {
    primary: 'green',
    secondary: 'yellow',
    accent: 'magenta',
    error: 'red',
    success: 'green',
    warning: 'yellow'
  },
  ocean: {
    primary: 'blue',
    secondary: 'cyan',
    accent: 'yellow',
    error: 'red',
    success: 'green',
    warning: 'yellow'
  },
  sunset: {
    primary: 'magenta',
    secondary: 'yellow',
    accent: 'cyan',
    error: 'red',
    success: 'green',
    warning: 'yellow'
  }
};

export function getThemeColors(themeName: string = 'classic'): ThemeColors {
  return THEMES[themeName.toLowerCase()] || THEMES.classic;
}

/**
 * Replaces theme-based markup tags (like [primary], [secondary], [accent]) 
 * in a string with concrete colors depending on the active theme.
 */
export function applyThemeMarkup(text: string, themeName: string = 'classic'): string {
  const colors = getThemeColors(themeName);
  
  return text
    .replace(/\[primary\]/g, `[${colors.primary}]`)
    .replace(/\[\/primary\]/g, `[/${colors.primary}]`)
    .replace(/\[secondary\]/g, `[${colors.secondary}]`)
    .replace(/\[\/secondary\]/g, `[/${colors.secondary}]`)
    .replace(/\[accent\]/g, `[${colors.accent}]`)
    .replace(/\[\/accent\]/g, `[/${colors.accent}]`)
    .replace(/\[warning\]/g, `[${colors.warning}]`)
    .replace(/\[\/warning\]/g, `[/${colors.warning}]`)
    .replace(/\[success\]/g, `[${colors.success}]`)
    .replace(/\[\/success\]/g, `[/${colors.success}]`)
    .replace(/\[error\]/g, `[${colors.error}]`)
    .replace(/\[\/error\]/g, `[/${colors.error}]`);
}
