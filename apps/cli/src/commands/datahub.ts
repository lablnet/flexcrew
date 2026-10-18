import type { Command } from 'commander';

/** Register DataHub CLI actions without coupling them to the main program bootstrap. */
export function registerDataHubCommand(program: Command): void {
  program
    .command('datahub')
    .description('Manage DataHub datasets, runs, and StepWright extractions')
    .argument('[action]', 'list, run, or export', 'list')
    .option('--id <id>', 'Dataset or template ID')
    .option('--format <format>', 'Export format (xlsx, csv, tsv, json)', 'xlsx')
    .action(async (action, opts) => {
      const { getStorageProvider } = await import('@flexcrew/core/services/storage/factory.js');
      const datahub = getStorageProvider().datahub;

      if (action === 'list') {
        const datasets = await datahub.listDatasets();
        const templates = await datahub.listTemplates();
        console.log(`\n=== DataHub Datasets (${datasets.length}) ===`);
        for (const ds of datasets) {
          const runs = await datahub.listRuns(ds.id);
          console.log(`* ${ds.name} (ID: ${ds.id}) — ${runs.length} runs`);
        }
        console.log(`\n=== Saved StepWright Templates (${templates.length}) ===`);
        for (const tpl of templates) {
          console.log(`* ${tpl.name} (ID: ${tpl.id}) — URL: ${tpl.sourceUrl}`);
        }
      } else if (action === 'run') {
        if (!opts.id) {
          console.error('Error: specify --id <template-id> to run');
          process.exit(1);
        }
        const { runSavedTemplate } = await import(
          '@flexcrew/core/services/datahub/templateRunService.js'
        );
        const tpl = await datahub.getTemplate(opts.id);
        if (!tpl) {
          console.error(`Template not found: ${opts.id}`);
          process.exit(1);
        }
        console.log(`Running StepWright template: ${tpl.name} (zero LLM tokens)...`);
        const result = await runSavedTemplate(tpl.id);
        console.log(
          `Extracted ${result.rowCount} rows into dataset ${result.datasetId} (run ${result.runId}).`
        );
      } else if (action === 'export') {
        if (!opts.id) {
          console.error('Error: specify --id <dataset-id> to export');
          process.exit(1);
        }
        const { DataHubExportService } = await import(
          '@flexcrew/core/services/datahub/exportService.js'
        );
        const ds = await datahub.getDataset(opts.id);
        if (!ds) {
          console.error(`Dataset not found: ${opts.id}`);
          process.exit(1);
        }
        const allowedFormats = ['xlsx', 'csv', 'tsv', 'json'] as const;
        if (!allowedFormats.includes(opts.format)) {
          console.error(`Error: invalid --format "${opts.format}". Allowed: ${allowedFormats.join(', ')}`);
          process.exit(1);
        }
        const items = await datahub.getItems(ds.id);
        const outPath = `outputs/${ds.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.${opts.format}`;
        await DataHubExportService.exportDataset(
          opts.format,
          outPath,
          ds.name,
          items.map((i) => i.data)
        );
        console.log(`Exported dataset to: ${outPath}`);
      }
    });
}
