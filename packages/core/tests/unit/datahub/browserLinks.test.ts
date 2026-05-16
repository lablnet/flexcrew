import { describe, expect, it } from 'vitest';
import {
  resolveBrowserLink,
  resolveBrowserAddress,
} from '../../../src/services/datahub/browserLinks.js';
import { BuilderActionSchema } from '../../../src/types/datahubBuilder.js';
import { BrowserTabActionSchema } from '../../../src/types/datahubBrowser.js';

describe('Browser links and address input', () => {
  it.each([
    ['/project/agentbuild', 'https://lablnet.com/project/agentbuild'],
    ['../team', 'https://lablnet.com/team'],
    ['details', 'https://lablnet.com/projects/details'],
    ['?page=2', 'https://lablnet.com/projects/list?page=2'],
    ['#team', 'https://lablnet.com/projects/list#team'],
    ['//example.com/team', 'https://example.com/team'],
    ['https://other.example/team', 'https://other.example/team'],
  ])('resolves href %s against the source document', (value, expected) => {
    expect(resolveBrowserLink(value, 'https://lablnet.com/projects/list')).toBe(expected);
  });
  it('resolves document base tags and absolute URLs without a source', () => {
    expect(resolveBrowserLink('team', 'https://example.com/directory/')).toBe(
      'https://example.com/directory/team'
    );
    expect(resolveBrowserLink('https://example.com', '')).toBe('https://example.com/');
  });
  it.each([
    'javascript:alert(1)',
    'file:///etc/passwd',
    'data:text/html,test',
    'mailto:test@example.com',
    'https://user:pass@example.com',
    '',
  ])('rejects unsupported destination %s', (value) => {
    expect(() => resolveBrowserLink(value, 'https://example.com')).toThrow();
  });
  it.each([
    ['lablnet.com', 'https://lablnet.com/'],
    ['localhost:3000/test', 'https://localhost:3000/test'],
    ['https://lablnet.com', 'https://lablnet.com/'],
    ['/project/agentbuild', 'https://lablnet.com/project/agentbuild'],
    ['../team', 'https://lablnet.com/team'],
    ['details', 'https://lablnet.com/projects/details'],
    ['//other.example/a', 'https://other.example/a'],
  ])('accepts address %s without inventing an invalid hostname', (address, expected) => {
    expect(resolveBrowserAddress(address, 'https://lablnet.com/projects/list')).toBe(expected);
  });
  it('requests a source website before resolving a path in a blank tab', () => {
    expect(() => resolveBrowserAddress('/project', 'about:blank')).toThrow('Open a website');
    expect(() => resolveBrowserAddress('javascript:alert(1)', 'https://example.com')).toThrow(
      'HTTP(S)'
    );
  });
  it('keeps new builder and tab actions covered by the host contracts', () => {
    expect(
      BuilderActionSchema.parse({ action: 'open-link', fieldId: 'observed-link' }).action
    ).toBe('open-link');
    expect(BuilderActionSchema.parse({ action: 'return-source' }).action).toBe('return-source');
    expect(BrowserTabActionSchema.safeParse({ action: 'select' }).success).toBe(false);
    expect(BrowserTabActionSchema.parse({ action: 'new' }).action).toBe('new');
  });
});
