import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { preferencesSchema } from '@flexcrew/core/services/settings/preferences.js';
import { CodeIndexSettings } from './CodeIndexSettings.js';

afterEach(() => vi.unstubAllGlobals());

it('renders global indexing settings without a Code chat or project IPC', () => {
  const codeIndex = vi.fn(() => { throw new Error('No open project'); });
  vi.stubGlobal('window', { agentApi: { codeIndex } });
  const snapshot = { revision: 1, preferences: preferencesSchema.parse({}) } as SettingsSnapshot;
  const html = renderToStaticMarkup(createElement(CodeIndexSettings, { snapshot, onSaved: vi.fn(), onDirty: vi.fn() }));
  expect(html).toContain('Enable code indexing');
  expect(html).not.toContain('Rebuild index');
  expect(html).not.toContain('Open a Code chat');
  expect(codeIndex).not.toHaveBeenCalled();
});
