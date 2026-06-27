import { useCallback, useEffect, useMemo, useState } from 'react';
import { contrastRatio, isHexColor, parseHex } from '../lib/theme/color.js';
import type { CustomThemeSettings, OverrideKey } from '../lib/theme/themes.js';
import { exportTheme, importTheme } from '../lib/theme/themeShare.js';
import { downloadFile } from '../lib/download.js';
import { useTheme } from './useTheme.js';

/** Text field state that only commits valid hex values, so typing "#12" never recolors the app. */
export function useHexDraft(value: string, commit: (hex: string) => void) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const valid = isHexColor(draft);
  return {
    draft,
    valid,
    onChange: (next: string) => {
      setDraft(next);
      if (isHexColor(next)) commit(next.startsWith('#') ? next : `#${next}`);
    },
  };
}

/** View-model for the custom theme builder: current theme plus derived accessibility hints. */
export function useThemeEditor() {
  const theme = useTheme();
  const { custom } = theme;
  const textContrast = useMemo(() => contrastRatio(parseHex(custom.text), parseHex(custom.background)), [custom.text, custom.background]);
  const lowContrast = textContrast < 4.5;
  const setField = (field: keyof Pick<CustomThemeSettings, 'background' | 'accent' | 'text'>) => (hex: string) => theme.updateCustom({ [field]: hex });
  const [importError, setImportError] = useState('');

  /** Sets or clears (hex = null) an advanced per-token override. */
  const setOverride = useCallback((key: OverrideKey, hex: string | null) => {
    const next = { ...(theme.custom.overrides ?? {}) };
    if (hex) next[key] = hex; else delete next[key];
    theme.updateCustom({ overrides: next });
  }, [theme]);

  const download = useCallback(() => {
    const slug = theme.custom.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'theme';
    downloadFile(`${slug}.flexcrew-theme.json`, exportTheme(theme.custom), 'application/json');
  }, [theme.custom]);

  /** Reads a chosen file and applies it; surfaces a readable error instead of throwing. */
  const importFile = useCallback(async (file: File) => {
    const result = importTheme(await file.text());
    if (result.ok) { setImportError(''); theme.applyPreset(result.theme); } else setImportError(result.error);
  }, [theme]);

  return { ...theme, textContrast, lowContrast, setField, setOverride, download, importFile, importError };
}
