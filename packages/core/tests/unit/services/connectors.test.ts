import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import {
  getConnectorCatalog,
  getConnectorPreset,
  getPresetsByCategory,
} from '../../../src/services/connectors/catalog.js';
import { ConnectorService } from '../../../src/services/connectors/service.js';
import { getMcpServer } from '../../../src/services/mcp/store.js';

describe('Connector Catalog', () => {
  it('returns all predefined presets', () => {
    const catalog = getConnectorCatalog();
    expect(catalog.length).toBeGreaterThanOrEqual(35);
    const ids = catalog.map(p => p.id);
    expect(ids).toContain('github');
    expect(ids).toContain('gitlab');
    expect(ids).toContain('google-drive');
    expect(ids).toContain('google-workspace');
    expect(ids).toContain('gmail');
    expect(ids).toContain('google-calendar');
    expect(ids).toContain('google-docs');
    expect(ids).toContain('google-sheets');
    expect(ids).toContain('google-maps');
    expect(ids).toContain('notion');
    expect(ids).toContain('slack');
    expect(ids).toContain('zoom');
    expect(ids).toContain('dropbox');
    expect(ids).toContain('linear');
    expect(ids).toContain('jira');
    expect(ids).toContain('figma');
    expect(ids).toContain('airtable');
    expect(ids).toContain('clickup');
    expect(ids).toContain('asana');
    expect(ids).toContain('trello');
    expect(ids).toContain('confluence');
    expect(ids).toContain('discord');
    expect(ids).toContain('stripe');
    expect(ids).toContain('hubspot');
    expect(ids).toContain('zendesk');
    expect(ids).toContain('shopify');
    expect(ids).toContain('postgres');
    expect(ids).toContain('sqlite');
    expect(ids).toContain('supabase');
    expect(ids).toContain('redis');
    expect(ids).toContain('mongodb');
    expect(ids).toContain('docker');
    expect(ids).toContain('kubernetes');
    expect(ids).toContain('aws');
    expect(ids).toContain('cloudflare');
    expect(ids).toContain('todoist');
    expect(ids).toContain('sentry');
    expect(ids).toContain('brave-search');
    expect(ids).toContain('puppeteer');
    expect(ids).toContain('custom');
  });

  it('retrieves specific Google ecosystem presets with valid credentials schema', () => {
    const gmail = getConnectorPreset('gmail');
    expect(gmail).toBeDefined();
    expect(gmail?.name).toBe('Gmail');
    expect(gmail?.fields[0].key).toBe('GMAIL_CREDENTIALS');
    expect(gmail?.setupGuide.steps.length).toBeGreaterThan(0);

    const gDrive = getConnectorPreset('google-drive');
    expect(gDrive).toBeDefined();
    expect(gDrive?.fields[0].key).toBe('GOOGLE_DRIVE_CREDENTIALS');

    const gCal = getConnectorPreset('google-calendar');
    expect(gCal).toBeDefined();
    expect(gCal?.fields[0].key).toBe('GOOGLE_CALENDAR_CREDENTIALS');

    const gDocs = getConnectorPreset('google-docs');
    expect(gDocs).toBeDefined();
    expect(gDocs?.fields[0].key).toBe('GOOGLE_DOCS_CREDENTIALS');

    const gSheets = getConnectorPreset('google-sheets');
    expect(gSheets).toBeDefined();
    expect(gSheets?.fields[0].key).toBe('GOOGLE_SHEETS_CREDENTIALS');

    const gMaps = getConnectorPreset('google-maps');
    expect(gMaps).toBeDefined();
    expect(gMaps?.fields[0].key).toBe('GOOGLE_MAPS_API_KEY');
  });

  it('retrieves specific preset by id', () => {
    const github = getConnectorPreset('github');
    expect(github).toBeDefined();
    expect(github?.name).toBe('GitHub');
    expect(github?.transport).toBe('stdio');
    expect(github?.fields[0].key).toBe('GITHUB_PERSONAL_ACCESS_TOKEN');
    expect(github?.setupGuide.steps.length).toBeGreaterThan(0);
  });

  it('filters presets by category', () => {
    const devPresets = getPresetsByCategory('development');
    expect(devPresets.map(p => p.id)).toEqual(expect.arrayContaining(['github', 'gitlab']));

    const commPresets = getPresetsByCategory('communication');
    expect(commPresets.map(p => p.id)).toEqual(expect.arrayContaining(['slack', 'zoom']));
  });
});

describe('ConnectorService', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-connector-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup
    }
  });

  it('installs a connector from a preset with environment secrets', () => {
    ConnectorService.install(tempDir, {
      name: 'github-main',
      presetId: 'github',
      scope: 'local',
      transport: 'stdio',
      secrets: {
        GITHUB_PERSONAL_ACCESS_TOKEN: 'ghp_test12345',
      },
    });

    const server = getMcpServer(tempDir, 'github-main');
    expect(server).toBeDefined();
    expect(server).toMatchObject({
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-github'],
      env: {
        GITHUB_PERSONAL_ACCESS_TOKEN: 'ghp_test12345',
      },
    });

    const connectors = ConnectorService.list(tempDir);
    expect(connectors.length).toBe(1);
    expect(connectors[0].name).toBe('github-main');
    expect(connectors[0].presetId).toBe('github');
    expect(connectors[0].scope).toBe('local');
    expect(connectors[0].secretNames).toContain('GITHUB_PERSONAL_ACCESS_TOKEN');
  });

  it('installs a custom HTTP connector and retrieves it', () => {
    ConnectorService.install(tempDir, {
      name: 'remote-analytics',
      scope: 'local',
      transport: 'http',
      url: 'https://mcp.analytics.internal/api',
      secrets: {
        Authorization: 'Bearer secret-key',
      },
    });

    const connector = ConnectorService.get(tempDir, 'remote-analytics');
    expect(connector).toBeDefined();
    expect(connector?.transport).toBe('http');
    expect(connector?.url).toBe('https://mcp.analytics.internal/api');
    expect(connector?.secretNames).toContain('Authorization');
    expect(connector?.presetId).toBe('custom');
  });

  it('validates invalid connector names', () => {
    expect(() => {
      ConnectorService.install(tempDir, {
        name: 'Invalid Name With Spaces',
        scope: 'local',
        transport: 'stdio',
        command: 'echo',
      });
    }).toThrow('Connector name must contain');
  });

  it('removes an installed connector', () => {
    ConnectorService.install(tempDir, {
      name: 'to-remove',
      scope: 'local',
      transport: 'stdio',
      command: 'echo',
    });

    expect(ConnectorService.get(tempDir, 'to-remove')).toBeDefined();
    const removed = ConnectorService.remove(tempDir, 'to-remove', 'local');
    expect(removed).toBe(true);
    expect(ConnectorService.get(tempDir, 'to-remove')).toBeUndefined();
  });

  it('detects presets from command-line arguments', () => {
    const gitlab = ConnectorService.detectPreset('custom-gitlab', {
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-gitlab'],
    });
    expect(gitlab?.id).toBe('gitlab');

    const slack = ConnectorService.detectPreset('my-slack', {
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-slack'],
    });
    expect(slack?.id).toBe('slack');

    const notion = ConnectorService.detectPreset('team-notion', {
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-notion'],
    });
    expect(notion?.id).toBe('notion');

    const gmail = ConnectorService.detectPreset('custom-gmail-runner', {
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-gmail'],
    });
    expect(gmail?.id).toBe('gmail');

    const redis = ConnectorService.detectPreset('cache-db', {
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-redis'],
    });
    expect(redis?.id).toBe('redis');
  });

  it('builds config using preset defaults when parameters are omitted', () => {
    const config = ConnectorService.buildConfig({
      name: 'slack',
      presetId: 'slack',
      scope: 'local',
      transport: 'stdio',
      secrets: {
        SLACK_BOT_TOKEN: 'xoxb-123',
      },
    });

    expect(config).toMatchObject({
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-slack'],
      env: {
        SLACK_BOT_TOKEN: 'xoxb-123',
      },
    });
  });
});
