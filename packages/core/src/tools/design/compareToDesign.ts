import * as fs from 'node:fs';
import { z } from 'zod';
import type { MessageContent } from '@langchain/core/messages';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { requestApproval } from '../../services/agent/approval.js';
import { currentToolSignal } from '../../services/agent/interrupt.js';
import { COMPARE_TO_DESIGN_DESCRIPTION } from '../../prompts/tools/design/compareToDesign.js';
import { encodeChatCard } from '../../services/cards/chatCards.js';
import { getBrowserAccessPolicy } from '../../services/browser/background/bridge.js';
import { classifyBrowserUrl, describeBrowserOpen } from '../../services/browser/background/urlGuard.js';
import { getDesignComparer } from '../../services/design/compareBridge.js';
import { DESIGN_COMPARE_CARD } from '../../services/design/compareCard.js';
import { describeComparison } from '../../services/design/designCompare.js';
import { buildArtboardHtml } from '../../services/design/designHtml.js';
import { listHandoffPackages, readRoutes, rememberRoute, routePathOf } from '../../services/design/designRoutes.js';
import { devServersOf } from '../../services/preview/runtime.js';
import type { DesignDocument } from '../../types/design.js';
import { owningSessionName } from '../../utils/sessionNames.js';

export const COMPARE_TO_DESIGN_TOOL_NAME = 'compare_to_design';
const MAX_DESIGN_BYTES = 8_000_000;

const schema = z.object({
  screen: z.string().max(200).optional().describe('Name of the design screen; omit for the first one'),
  url: z.string().max(2000).optional().describe('Address of the page on this computer; remembered per screen'),
  package: z.string().max(200).optional().describe('Handoff package name when there are several'),
  all_screens: z.boolean().optional().describe('Check every screen whose page is already remembered, each at its own screen size (so a phone screen and a desktop screen are each checked at theirs)'),
});

/** Screens checked in one `all_screens` call, and how many of them come with pictures for the model. */
export const ALL_SCREENS_LIMITS = { screens: 6, withImages: 2 } as const;

function readDesign(file: string): DesignDocument | null {
  try {
    if (fs.statSync(file).size > MAX_DESIGN_BYTES) return null;
    const doc = JSON.parse(fs.readFileSync(file, 'utf8')) as DesignDocument;
    // A file on disk is data: every screen must have what the comparison reads from it.
    const valid = Array.isArray(doc?.artboards) && doc.artboards.length > 0 && doc.artboards.every(board => (
      !!board && typeof board.id === 'string' && typeof board.name === 'string'
      && Number.isFinite(board.width) && board.width >= 16 && board.width <= 10_000
      && Number.isFinite(board.height) && board.height >= 16 && board.height <= 10_000
      && Array.isArray(board.elements)
    ));
    return valid ? doc : null;
  } catch {
    return null;
  }
}

export class CompareToDesignTool extends CoreTool<typeof schema> {
  name = COMPARE_TO_DESIGN_TOOL_NAME;
  description = COMPARE_TO_DESIGN_DESCRIPTION;
  schema = schema;

  async _call(input: z.infer<typeof schema>): Promise<MessageContent> {
    const agent = getParentAgentContext()?.agent;
    if (agent?.config.isSubagent || (agent && agent.agentMode !== 'build')) return '[ERROR] compare_to_design is available in primary Code sessions only.';
    // The design package and the page are files on this computer.
    if (agent?.config.remote) return '[INFO] compare_to_design works on a project on this computer, not on another machine.';
    const owner = agent ? owningSessionName(agent) : 'default';
    const comparer = getDesignComparer();
    if (!comparer) return '[INFO] compare_to_design needs the FlexCrew desktop app.';

    const packages = listHandoffPackages(this.workspace.root);
    const pkg = input.package ? packages.find(candidate => candidate.name === input.package) : packages[0];
    if (!pkg) return `[INFO] ${input.package ? `No design handoff package named "${input.package}".` : 'This project has no design handoff package. Use "Code it" in a Design chat first.'}`;
    const doc = readDesign(pkg.designJson);
    if (!doc) return '[ERROR] The package\'s design.json cannot be read.';

    if (input.all_screens) return this.checkAll(owner, comparer, pkg.dir, doc);

    const wanted = input.screen?.trim().toLowerCase();
    const board = wanted
      ? doc.artboards.find(candidate => candidate.id.toLowerCase() === wanted || candidate.name.toLowerCase() === wanted)
      : doc.artboards.find(candidate => candidate.id === doc.startArtboardId) ?? doc.artboards[0];
    if (!board) return `[ERROR] The design has no screen named "${input.screen}". Screens: ${doc.artboards.map(candidate => candidate.name).join(', ')}.`;

    let address = input.url?.trim();
    if (!address) {
      const route = readRoutes(pkg.dir)[board.name];
      const live = devServersOf(owner).find(server => server.running);
      if (!route || !live) return `[INFO] Which page shows "${board.name}"? Give "url" (the running preview's address plus the screen's path)${live ? '' : ', and start the preview with preview_start first'}. It is remembered for next time.`;
      address = new URL(route, live.url).toString();
    }
    const destination = await this.approve(owner, address);
    if (typeof destination === 'string') return destination;
    return this.checkScreen(owner, comparer, pkg.dir, doc, board, destination.url);
  }

  /** Classify the address and ask once per host; a string is the message to give the model instead. */
  private async approve(owner: string, address: string): Promise<{ url: string } | string> {
    const destination = await classifyBrowserUrl(address);
    if (!destination.local) return '[ERROR] compare_to_design checks a page running on this computer (for example the dev server from preview_start).';
    const policy = getBrowserAccessPolicy();
    const reason = policy.approvalNeeded(owner, destination);
    if (reason) {
      const [approved, message] = await requestApproval('web_browser', describeBrowserOpen(destination, reason));
      if (!approved) return `[DENIED BY USER] ${message || 'Loading the page was denied.'}`;
      policy.recordApproval(owner, destination);
    }
    return destination;
  }

  /** Every screen with a remembered page on the running preview, each at its own size (a phone and a desktop screen are each checked at theirs). */
  private async checkAll(owner: string, comparer: NonNullable<ReturnType<typeof getDesignComparer>>, pkgDir: string, doc: DesignDocument): Promise<MessageContent> {
    const routes = readRoutes(pkgDir);
    const live = devServersOf(owner).find(server => server.running);
    if (!live) return '[INFO] Start the preview with preview_start first, then check the screens.';
    const known = doc.artboards.filter(board => routes[board.name]).slice(0, ALL_SCREENS_LIMITS.screens);
    if (known.length === 0) return '[INFO] No screen has a remembered page yet. Check one screen with "url" first; the page is remembered for next time.';
    const out: Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> = [];
    let withImages = 0;
    for (const board of known) {
      const destination = await this.approve(owner, new URL(routes[board.name]!, live.url).toString());
      if (typeof destination === 'string') { out.push({ type: 'text', text: `"${board.name}": ${destination}` }); continue; }
      const result = await this.checkScreen(owner, comparer, pkgDir, doc, board, destination.url);
      const parts = typeof result === 'string' ? [{ type: 'text' as const, text: result }] : (result as typeof out);
      // Pictures cost a lot of context: only the first few screens bring them, the rest give the numbers.
      const text = parts.filter(part => part.type === 'text');
      out.push(...(withImages < ALL_SCREENS_LIMITS.withImages ? parts : text));
      if (parts.some(part => part.type === 'image_url')) withImages += 1;
    }
    return out;
  }

  /** Render one screen and the page, compare them, remember the route and build the result. */
  private async checkScreen(owner: string, comparer: NonNullable<ReturnType<typeof getDesignComparer>>, pkgDir: string, doc: DesignDocument, board: DesignDocument['artboards'][number], url: string): Promise<MessageContent> {
    let result;
    try {
      result = await comparer.compare({ owner, designHtml: buildArtboardHtml(doc, board.id), width: board.width, height: board.height, previewUrl: url }, currentToolSignal());
    } catch (error) {
      return `[ERROR] ${error instanceof Error ? error.message.slice(0, 500) : 'The comparison failed.'}`;
    }
    const route = routePathOf(url);
    if (route) {
      try { rememberRoute(pkgDir, board.name, route); } catch { /* the check is still valid without the memory */ }
    }
    const card = encodeChatCard(DESIGN_COMPARE_CARD, {
      id: result.id, screen: board.name, url: url, width: result.comparison.width, height: result.comparison.height,
      differing: result.comparison.differing, regions: result.comparison.regions, moreRegions: result.comparison.moreRegions,
    });
    return [
      { type: 'text', text: `Design "${board.name}" (first picture) against ${url} (second picture), both at ${result.comparison.width}×${result.comparison.height}.\n${describeComparison(result.comparison)}\n\n${card}` },
      { type: 'image_url', image_url: { url: result.designImage } },
      { type: 'image_url', image_url: { url: result.buildImage } },
    ];
  }
}
