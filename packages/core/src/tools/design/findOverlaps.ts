import { z } from 'zod';
import { CoreTool } from '../base.js';
import { DesignCanvasStore } from '../../services/design/designCanvasStore.js';
import { checkArtboardLayout, formatLayoutProblems } from '../../services/design/designLayout.js';
import { FIND_DESIGN_OVERLAPS_TOOL_DESCRIPTION } from '../../prompts/tools/design/findOverlaps.js';

const schema = z.object({
  artboard_id: z.string().optional().describe('Check one artboard; omit to check every artboard'),
});

export class FindDesignOverlapsTool extends CoreTool<typeof schema> {
  name = 'find_design_overlaps';
  description = FIND_DESIGN_OVERLAPS_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ artboard_id }: z.infer<typeof schema>): Promise<string> {
    const doc = DesignCanvasStore.load();
    const boards = artboard_id ? doc.artboards.filter((a) => a.id === artboard_id) : doc.artboards;
    if (boards.length === 0) return `[Error] Artboard not found: ${artboard_id}`;

    const reports = boards.map((ab) => {
      const problems = checkArtboardLayout(ab);
      return { ab, problems, text: formatLayoutProblems(`${ab.name} (id: ${ab.id}, ${ab.width}×${ab.height})`, problems) };
    });
    const failing = reports.filter((r) => r.problems.some((p) => p.severity === 'error')).length;
    const header = failing
      ? `${failing} of ${reports.length} artboard(s) have layout errors. Fix them now, then call find_design_overlaps again.`
      : `[OK] No layout errors in ${reports.length} artboard(s).`;
    return [header, ...reports.map((r) => r.text)].join('\n\n');
  }
}
