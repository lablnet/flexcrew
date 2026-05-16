import { randomUUID } from 'node:crypto';
import type {
  BrowserElementPick,
  BuilderAction,
  BuilderTemplateRequest,
} from '@flexcrew/core/types/datahubBuilder.js';
import {
  builderFieldName,
  buildSelectedTemplate,
} from '@flexcrew/core/services/datahub/templateBuilder.js';
import type { BrowserSession } from './datahubBrowserSession.js';
import { resolveBrowserLink } from '@flexcrew/core/services/datahub/browserLinks.js';
import { runBrowserDom } from './datahubDocument.js';

/** Keep a per-chat human-authored draft separate from saved templates and agent execution. */
export class BrowserTemplateBuilder {
  private generation = 0;
  private selecting = false;
  /** Bind the draft to its native browser and state publisher. */
  constructor(
    private readonly entry: BrowserSession,
    private readonly publish: () => void
  ) {}

  /** Lazily create the builder state; a draft never persists implicitly. */
  private get draft() {
    return (this.entry.state.builder ??= { picking: false, fields: [] });
  }

  /** Intercept one human click, rejecting stale responses from a closed mode or replaced document. */
  async pick(x: number, y: number): Promise<void> {
    if (!this.draft.picking || this.selecting) return;
    this.selecting = true;
    const generation = this.generation;
    try {
      const selected = (await runBrowserDom(this.entry.view.webContents, 'picker_pick', {
        x,
        y,
      })) as Omit<BrowserElementPick, 'id'>;
      if (generation !== this.generation || !this.draft.picking) return;
      this.draft.selection = { ...selected, id: randomUUID() };
      this.draft.picking = false;
      this.draft.error = undefined;
    } catch (error) {
      if (generation === this.generation && this.draft.picking)
        this.draft.error = error instanceof Error ? error.message : String(error);
    } finally {
      this.selecting = false;
    }
    this.publish();
  }

  /** Forget the current document's selection while retaining labelled fields for explicit validation. */
  navigated(): void {
    this.generation++;
    if (!this.entry.state.builder) return;
    this.draft.picking = false;
    this.draft.selection = undefined;
    this.publish();
  }

  /** Leave selection mode without removing labelled fields. */
  async stop(): Promise<void> {
    this.generation++;
    if (this.entry.state.builder) {
      this.draft.picking = false;
      this.draft.selection = undefined;
    }
    if (!this.entry.view.webContents.isDestroyed() && this.entry.view.webContents.getURL())
      await runBrowserDom(this.entry.view.webContents, 'picker_stop').catch(() => {});
    this.publish();
  }

  /** Apply only human builder operations, checking selected node identity again before labelling. */
  async action(input: BuilderAction): Promise<void> {
    const { entry } = this;
    if (input.action === 'stop') return this.stop();
    if (entry.running || entry.state.handoff)
      throw new Error('Stop the active operation or finish sign-in before building a template.');
    this.draft.error = undefined;
    if (input.action === 'start') {
      if (!/^https?:\/\//.test(entry.view.webContents.getURL()))
        throw new Error('Open a page before selecting fields.');
      const generation = ++this.generation;
      if (await runBrowserDom(entry.view.webContents, 'access_gate'))
        throw new Error('Sign in or complete verification before selecting fields.');
      if (generation !== this.generation) throw new Error('Selection was interrupted. Try again.');
      await runBrowserDom(entry.view.webContents, 'picker_start');
      if (generation !== this.generation) {
        await runBrowserDom(entry.view.webContents, 'picker_stop').catch(() => {});
        throw new Error('Selection was interrupted. Open the browser and pick again.');
      }
      this.draft.selection = undefined;
      this.draft.picking = true;
    } else if (input.action === 'clear') {
      await this.stop();
      entry.state.builder = { picking: false, fields: [] };
    } else if (input.action === 'remove') {
      if (!input.fieldId || !this.draft.fields.some((field) => field.id === input.fieldId))
        throw new Error('Selected field was not found.');
      this.draft.fields = this.draft.fields.filter(
        (field) => field.id !== input.fieldId && field.parentId !== input.fieldId
      );
      if (this.draft.detail?.fieldId === input.fieldId) this.draft.detail = undefined;
      if (!this.draft.fields.length) this.draft.sourceUrl = undefined;
    } else if (input.action === 'add') {
      const selection = this.draft.selection;
      if (!selection || selection.id !== input.selectionId)
        throw new Error('Pick an element before labelling it.');
      const current = (await runBrowserDom(entry.view.webContents, 'picker_verify')) as Omit<
        BrowserElementPick,
        'id'
      >;
      if (
        this.draft.selection !== selection ||
        current.documentId !== selection.documentId ||
        current.url !== selection.url ||
        current.selector !== selection.selector
      )
        throw new Error('The selected page changed. Pick the field again.');
      const expectedUrl = this.draft.detail?.url ?? this.draft.sourceUrl;
      if (expectedUrl && expectedUrl !== current.url)
        throw new Error('Clear the draft before selecting fields from another page.');
      const name = builderFieldName(input.name ?? '');
      if (this.draft.fields.some((field) => field.name.toLowerCase() === name.toLowerCase()))
        throw new Error('Field names must be unique.');
      if (this.draft.fields.length >= 30)
        throw new Error('A template can contain at most 30 selected fields.');
      const dataType = input.dataType ?? 'text';
      if (dataType !== 'text' && current[dataType] === undefined)
        throw new Error('This element has no ' + dataType + ' attribute.');
      this.draft.fields.push({
        id: randomUUID(),
        parentId: this.draft.detail?.fieldId,
        name,
        selector: current.selector,
        dataType,
        baseUrl: current.baseUrl ?? current.url,
        sample: dataType === 'text' ? current.text : (current[dataType] ?? ''),
        group: current.group,
      });
      if (!this.draft.detail) this.draft.sourceUrl = current.url;
      this.draft.selection = undefined;
    }
    this.publish();
  }

  /** Resolve a human-selected sample link without accepting a renderer-supplied URL. */
  linkTarget(fieldId?: string) {
    const field = this.draft.fields.find((field) => field.id === fieldId && !field.parentId);
    if (!field || field.dataType !== 'href' || !field.sample || !this.draft.sourceUrl)
      throw new Error('Choose a saved link URL field on the source page.');
    if (this.draft.fields.some((child) => child.parentId && child.parentId !== field.id))
      throw new Error('Remove existing detail fields before choosing another link column.');
    return {
      fieldId: field.id,
      url: resolveBrowserLink(field.sample, field.baseUrl ?? this.draft.sourceUrl),
    };
  }

  /** Keep the inspected detail-page context separate from the list source and its repeated fields. */
  editDetail(detail?: { fieldId: string; url: string }): void {
    this.draft.detail = detail;
    this.publish();
  }

  /** Compile only host-retained selections; renderer requests cannot inject arbitrary selectors. */
  compile(input: BuilderTemplateRequest) {
    if (!this.draft.sourceUrl) throw new Error('Select and label at least one field.');
    return {
      sourceUrl: this.draft.sourceUrl,
      templates: buildSelectedTemplate(
        this.draft.sourceUrl,
        this.draft.fields,
        input.scope,
        input.includeRecorded ? this.entry.steps : [],
        input.pagination
      ),
    };
  }
}
