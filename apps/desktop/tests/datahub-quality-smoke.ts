import assert from 'node:assert/strict';
import type { BrowserWindow, WebContentsView } from 'electron';
import { getDatasetStore } from '@flexcrew/core/services/datahub/datasetStore.js';
import type { ExtractionTemplate } from '@flexcrew/core/types/datahub.js';

/** Yield to renderer updates between actual IPC-driven user interactions. */
const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** Verify Quality Settings and Report through the production renderer, preload, and IPC adapters. */
export async function verifyQualityUi(
  window: BrowserWindow,
  view: WebContentsView,
  templateId: string,
  setDataHubActive: (active: boolean) => void
): Promise<void> {
  const catalog = getDatasetStore();
  const click = (label: string) =>
    window.webContents.executeJavaScript(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(${JSON.stringify(label)})).click()`
    );

  // 1. Navigate to Templates tab and open Quality settings directly
  await click('Templates (');
  await pause(150);

  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Quality checks')).click()`
  );
  await pause(200);

  // Verify dialog is open and Quality checks settings panel is visible
  assert.match(
    await window.webContents.executeJavaScript('document.querySelector("[role=dialog]").innerText'),
    /Field quality checks/
  );

  // Verify switching tabs in the inspector
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent.includes('Template JSON')).click()`
  );
  await pause(150);
  assert.match(
    await window.webContents.executeJavaScript('document.querySelector("[role=dialog]").innerText'),
    /Template definition/
  );

  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent.includes('Quality checks')).click()`
  );
  await pause(150);
  assert.match(
    await window.webContents.executeJavaScript('document.querySelector("[role=dialog]").innerText'),
    /Field quality checks/
  );

  // 2. Test saving quality rules through the UI form
  // Toggle "Enable quality checks"
  await window.webContents.executeJavaScript(
    `(()=>{
      const dialog = document.querySelector('[role=dialog]');
      const enableBox = dialog.querySelector('input[aria-label="Enable quality checks"]');
      if (!enableBox.checked) enableBox.click();
    })()`
  );
  await pause(100);

  // Check required field for 'name'
  await window.webContents.executeJavaScript(
    `(()=>{
      const dialog = document.querySelector('[role=dialog]');
      const nameBox = dialog.querySelector('input[aria-label="Require name"]');
      if (nameBox && !nameBox.checked) nameBox.click();
    })()`
  );
  await pause(100);

  // Set min rows to 1
  await window.webContents.executeJavaScript(
    `(()=>{
      const dialog = document.querySelector('[role=dialog]');
      const minInput = dialog.querySelector('input[aria-label="Minimum rows"]');
      if (minInput) {
        minInput.value = '1';
        minInput.dispatchEvent(new Event('input', { bubbles: true }));
        minInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    })()`
  );
  await pause(100);

  // Click Save quality rules
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent.includes('Save quality rules')).click()`
  );
  await pause(200);

  // Verify success status
  assert.match(
    await window.webContents.executeJavaScript('document.querySelector("[role=dialog]").innerText'),
    /Quality rules saved/
  );

  // Verify catalog template persistence
  const updatedTemplate = catalog.getTemplate(templateId);
  assert(updatedTemplate);
  assert.equal(updatedTemplate.qualityRules?.enabled, true);
  assert.deepEqual(updatedTemplate.qualityRules?.requiredFields, ['name']);
  assert.equal(updatedTemplate.qualityRules?.minRows, 1);

  // Close inspector
  await window.webContents.executeJavaScript(
    `document.querySelector('[title="Close details"]').click()`
  );
  await pause(150);

  // 3. Test IPC security and optimistic concurrency protection
  setDataHubActive(false);
  const staleSave = await window.webContents.executeJavaScript(
    `window.agentApi.saveDataHubQualitySettings('chat-a', ${JSON.stringify(templateId)}, { enabled: true, onFailure: 'block', requiredFields: [], urlFields: [], allowRelativeUrls: false, detectDuplicates: true }, 'rev').then(()=>false, err=>err.message)`
  );
  assert.match(String(staleSave), /not active/);

  setDataHubActive(true);
  const concurrencyError = await window.webContents.executeJavaScript(
    `window.agentApi.saveDataHubQualitySettings('chat-a', ${JSON.stringify(templateId)}, { enabled: true, onFailure: 'block', requiredFields: [], urlFields: [], allowRelativeUrls: false, detectDuplicates: true }, 'outdated-rev').then(()=>false, err=>err.message)`
  );
  assert.match(String(concurrencyError), /changed/);

  // 4. Verify quality report display in dataset view
  // Save a dataset with a quality report attached to its latest run
  const testDsId = 'quality-report-ds';
  catalog.saveDataset({
    id: testDsId,
    name: 'Quality Report Test',
    schema: { name: 'string' },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  catalog.saveRun({
    id: 'quality-run-1',
    datasetId: testDsId,
    templateId,
    status: 'completed',
    rowCount: 2,
    qualityReport: {
      status: 'warning',
      rowCount: 2,
      totalIssues: 1,
      counts: { missing_required: 1, duplicate_row: 0, invalid_url: 0, row_count: 0 },
      issues: [{ code: 'missing_required', row: 2, field: 'name', message: 'Row 2: required field "name" is missing or blank.' }],
      truncated: false,
      rules: updatedTemplate.qualityRules!,
      checkedAt: new Date().toISOString(),
    },
    createdAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
  });
  catalog.saveItems([
    { id: 'item-1', datasetId: testDsId, runId: 'quality-run-1', data: { name: 'Alpha' }, createdAt: '' },
    { id: 'item-2', datasetId: testDsId, runId: 'quality-run-1', data: { name: '' }, createdAt: '' },
  ]);

  // Navigate to Datasets tab
  await click('Datasets (');
  await pause(150);

  // Check that dataset card shows quality badge
  assert.match(
    await window.webContents.executeJavaScript('document.body.innerText'),
    /Quality warning/
  );

  // Open dataset records inspector
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Records').click()`
  );
  await pause(200);

  // Verify Quality report is rendered inside inspector
  assert.match(
    await window.webContents.executeJavaScript('document.querySelector("[role=dialog]").innerText'),
    /Quality warning · 2 rows checked · 1 issues/
  );
  assert.match(
    await window.webContents.executeJavaScript('document.querySelector("[role=dialog]").innerText'),
    /Row 2: required field/
  );

  // Close inspector dialog
  await window.webContents.executeJavaScript(
    `document.querySelector('[title="Close details"]').click()`
  );
  await pause(150);

  // Clean up test dataset
  catalog.deleteDataset(testDsId);

  console.log('PASS: DataHub quality settings UI, tab switching, form persistence, IPC security, optimistic concurrency, and dataset quality report display');
}

