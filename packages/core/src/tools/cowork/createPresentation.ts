/**
 * Cowork tool: create PowerPoint (.pptx) decks or Markdown slide outlines in outputs/.
 */
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { buildPptxBuffer } from '../../utils/officeXml.js';
import { CREATE_PRESENTATION_TOOL_DESCRIPTION } from '../../prompts/tools/cowork/createPresentation.js';
import { resolveCoworkOutputPath } from './coworkPaths.js';
import { requestApproval } from '../../services/agent/approval.js';

const schema = z.object({
  filename: z.string().describe('Output path under outputs/ (e.g. deck.pptx or deck.md)'),
  title: z.string(),
  slides: z.array(
    z.object({
      title: z.string(),
      bullets: z.array(z.string()).optional(),
      notes: z.string().optional(),
    })
  ),
});

/**
 * Writes a slide deck outline as Markdown with bullets and speaker notes.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class CreatePresentationTool extends CoreTool<typeof schema> {
  name = 'create_presentation';
  description = CREATE_PRESENTATION_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ filename, title, slides }: z.infer<typeof schema>): Promise<string> {
    const resolved = resolveCoworkOutputPath(this.workspace, filename);
    if (!resolved.ok) return resolved.error;
    const { outPath } = resolved;
    const [approved, reason] = await requestApproval('file_write', `Create presentation outputs/${filename}`, [outPath]);
    if (!approved) return `[DENIED] ${reason}`;

    if (filename.toLowerCase().endsWith('.pptx')) {
      const buffer = await buildPptxBuffer({ title, slides });
      fs.writeFileSync(outPath, buffer);
      return `[OK] Created outputs/${filename} (${slides.length} slides, pptx)`;
    }

    const parts = [`# ${title}`, '', `*${slides.length} slides*`, ''];
    slides.forEach((slide, i) => {
      parts.push(`---`, '', `## Slide ${i + 1}: ${slide.title}`, '');
      if (slide.bullets?.length) {
        for (const b of slide.bullets) parts.push(`- ${b}`);
        parts.push('');
      }
      if (slide.notes) parts.push(`*Notes:* ${slide.notes}`, '');
    });
    fs.writeFileSync(outPath, parts.join('\n'), 'utf-8');
    return `[OK] Created outputs/${filename} (${slides.length} slides)`;
  }
}