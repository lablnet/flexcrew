import { StepWrightRunner } from '../../../src/services/datahub/stepwrightRunner.js';
import { DiscoverAndExtractTool } from '../../../src/tools/datahub/discoverAndExtract.js';
import { ExportDatasetTool } from '../../../src/tools/datahub/exportDataset.js';
import { DataHubExportService } from '../../../src/services/datahub/exportService.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as storage from '../../../src/services/datahub/datasetStore.js';
import {
  SaveTemplateTool,
  GetTemplateTool,
  ValidateTemplateTool,
} from '../../../src/tools/datahub/saveTemplate.js';
import { getAgentTools } from '../../../src/agent/graph/builder.js';
import { applyRolePolicy } from '../../../src/agent/roles.js';
import { DEFAULT_AGENT_CONFIG } from '../../../src/agent/constants.js';
import type { AgentRuntime } from '../../../src/types/agent_runtime.js';

afterEach(() => vi.restoreAllMocks());

describe('DataHub capabilities', () => {
  it('excludes filesystem, Git, shell, extension tools and every delegation but delegate_to_server, even with permissive configuration', () => {
    const fake = {
      role: 'datahub',
      agentMode: 'datahub',
      config: {},
      extraTools: [{ name: 'git_commit' }, { name: 'save_template' }],
      mcpTools: [{ name: 'run_shell' }, { name: 'mcp_call' }],
    } as unknown as AgentRuntime;
    expect(
      getAgentTools(fake)
        .map((t) => t.name)
        .sort()
    ).toEqual([
      'ask_multiple_choice',
      'datahub_browser',
      'delegate_to_server',
      'diff_datasets',
      'discover_and_extract',
      'export_dataset',
      'get_template',
      'list_datasets',
      'read_url',
      'run_template',
      'save_template',
      'validate_template',
      'web_search',
    ]);
    fake.config = applyRolePolicy('datahub', DEFAULT_AGENT_CONFIG);
    expect(getAgentTools(fake).some((t) => t.name === 'read_file')).toBe(false);
    fake.config.disallowedTools = ['read_url'];
    expect(getAgentTools(fake).some((t) => t.name === 'read_url')).toBe(false);
  });

  it('validates a template before saving and retrieves it after reopening the store', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'datahub-save-'));
    const file = join(dir, 'catalog.sqlite');
    let store = new storage.DatasetStore(file);
    vi.spyOn(storage, 'getDatasetStore').mockImplementation(() => store);
    try {
      vi.spyOn(StepWrightRunner, 'runTemplates').mockResolvedValue([{ name: 'Alpha' }]);
      const result = JSON.parse(
        await new SaveTemplateTool().invoke({
          name: 'Company names',
          url: 'https://example.com',
          templates: [
            {
              tab: 'main',
              initSteps: [],
              perPageSteps: [
                { id: 'name', action: 'data', object_type: 'css', object: '.company', key: 'name' },
              ],
            },
          ],
        })
      );
      expect(result.status).toBe('saved');
      expect(result.verified).toBe(true);
      expect(result.rowCount).toBe(1);
      store.close();
      store = new storage.DatasetStore(file);
      expect(store.listTemplates()).toHaveLength(1);
      const retrieved = JSON.parse(
        await new GetTemplateTool().invoke({ template_id: result.template.id })
      );
      expect(retrieved.templates).toEqual(result.template.templates);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('DataHub validation and persistence', () => {
  const templates = [
    {
      tab: 'main',
      initSteps: [{ id: 'nav', action: 'navigate' as const, value: 'https://example.com' }],
      perPageSteps: [{ id: 'name', action: 'data' as const, object: '.company', key: 'name' }],
    },
  ];
  it('validates without saving, rejects blank/error results, and saves only verified records', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'datahub-verify-'));
    const store = new storage.DatasetStore(join(dir, 'test.sqlite'));
    vi.spyOn(storage, 'getDatasetStore').mockReturnValue(store);
    const runner = vi.spyOn(StepWrightRunner, 'runTemplates');
    try {
      runner.mockResolvedValue([{ name: 'Alpha' }]);
      expect(JSON.parse(await new ValidateTemplateTool().invoke({ templates }))).toMatchObject({
        valid: true,
        rowCount: 1,
        records: [{ name: 'Alpha' }],
      });
      expect(store.listTemplates()).toHaveLength(0);
      for (const rows of [[], [{}], [{ name: '' }]]) {
        runner.mockResolvedValue(rows);
        await expect(
          new SaveTemplateTool().invoke({
            name: 'Companies',
            url: 'https://example.com',
            templates,
          })
        ).rejects.toThrow('no usable records');
      }
      runner.mockRejectedValue(new Error('Selector error'));
      expect(JSON.parse(await new ValidateTemplateTool().invoke({ templates }))).toMatchObject({
        valid: false,
        error: 'Selector error',
        saved: false,
      });
      await expect(
        new SaveTemplateTool().invoke({ name: 'Companies', url: 'https://example.com', templates })
      ).rejects.toThrow('Selector error');
      expect(store.listTemplates()).toHaveLength(0);
      runner.mockResolvedValue([{ name: 'Alpha' }]);
      const saved = JSON.parse(
        await new SaveTemplateTool().invoke({
          name: 'Companies',
          url: 'https://example.com',
          templates,
        })
      );
      await new SaveTemplateTool().invoke({
        template_id: saved.template.id,
        name: 'Fixed companies',
        url: 'https://example.com',
        templates,
      });
      expect(store.listTemplates()).toHaveLength(1);
      expect(store.getTemplate(saved.template.id)?.name).toBe('Companies');
      expect(store.templateHistory.reviews(saved.template.id)[0]).toMatchObject({
        status: 'pending',
        candidate: { name: 'Fixed companies' },
      });
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('never saves a template during extraction, rejects zero rows, and exports persisted records without a workspace', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'datahub-extract-'));
    const store = new storage.DatasetStore(join(dir, 'test.sqlite'));
    vi.spyOn(storage, 'getDatasetStore').mockReturnValue(store);
    const runner = vi.spyOn(StepWrightRunner, 'runTemplates').mockResolvedValue([]);
    try {
      const input = {
        url: 'https://example.com',
        instruction: 'Companies',
        templates,
        is_recurring: true,
      };
      await expect(new DiscoverAndExtractTool().invoke(input)).rejects.toThrow('no usable records');
      expect(store.listDatasets()).toHaveLength(0);
      runner.mockResolvedValue([{ name: 'Alpha' }]);
      const result = JSON.parse(await new DiscoverAndExtractTool().invoke(input));
      expect(store.listTemplates()).toHaveLength(0);
      expect(store.getItems(result.datasetId)[0].data).toEqual({ name: 'Alpha' });
      const exporter = vi
        .spyOn(DataHubExportService, 'exportDataset')
        .mockResolvedValue('export.csv');
      const exported = JSON.parse(
        await new ExportDatasetTool().invoke({ dataset_id: result.datasetId, format: 'csv' })
      );
      expect(exported).toMatchObject({ status: 'exported', rowCount: 1 });
      expect(exporter.mock.calls[0][3]).toEqual([{ name: 'Alpha' }]);
      // Normalize separators so the check also holds for Windows paths.
      expect(exported.path.replace(/\\/g, '/')).toContain('datahub/exports');
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
