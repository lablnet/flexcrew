/**
 * Cowork tool: create formatted DOCX or Markdown documents in outputs/.
 */
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { buildDocxBuffer } from '../../utils/officeXml.js';
import { CREATE_DOCUMENT_TOOL_DESCRIPTION } from '../../prompts/tools/cowork/createDocument.js';

const schema = z.object({
  filename: z.string().describe('Output path under outputs/ (e.g. report.docx or report.md)'),
  title: z.string().describe('Document title'),
  sections: z
    .array(
      z.object({
        heading: z.string(),
        body: z.string(),
      })
    )
    .describe('Document sections'),
});

/**
 * Writes a structured Markdown report with titled sections to outputs/.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class CreateDocumentTool extends CoreTool<typeof schema> {
  name = 'create_document';
  description = CREATE_DOCUMENT_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ filename, title, sections }: z.infer<typeof schema>): Promise<string> {
    const outputsDir = path.join(this.workspace.root, 'outputs');
    if (!fs.existsSync(outputsDir)) fs.mkdirSync(outputsDir, { recursive: true });
    const outPath = path.join(outputsDir, filename);

    if (filename.toLowerCase().endsWith('.docx')) {
      const buffer = await buildDocxBuffer({ title, sections });
      fs.writeFileSync(outPath, buffer);
      return `[OK] Created outputs/${filename} (${sections.length} sections, docx)`;
    }

    const parts = [`# ${title}`, ''];
    for (const s of sections) {
      parts.push(`## ${s.heading}`, '', s.body, '');
    }
    const fullContent = parts.join('\n');
    fs.writeFileSync(outPath, fullContent, 'utf-8');
    return `[OK] Created outputs/${filename}\n\n${fullContent}`;
  }
}