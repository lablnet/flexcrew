import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import { CoreTool } from '../../../src/tools/base.js';
import { CreateDocumentTool } from '../../../src/tools/cowork/createDocument.js';
import { CreatePresentationTool } from '../../../src/tools/cowork/createPresentation.js';
import { extractDocxMarkdown, extractPptxSlides } from '../../../src/utils/officeXml.js';

const tempDirs: string[] = [];

function makeWorkspace(): { root: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-deliverables-'));
  tempDirs.push(root);
  CoreTool.setWorkspace({ root } as any);
  return { root };
}

afterEach(() => {
  while (tempDirs.length) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('cowork deliverables', () => {
  it('creates a valid OOXML .docx report and preserves .md support', async () => {
    const ws = makeWorkspace();
    const tool = new CreateDocumentTool();

    const docxRes = await tool._call({
      filename: 'quarterly-report.docx',
      title: 'Q4 Summary',
      sections: [
        { heading: 'Highlights', body: 'Revenue grew 24%.\n- Launched Desktop\n- Shipped OOXML' },
      ],
    });
    expect(docxRes).toContain('quarterly-report.docx');
    expect(docxRes).toContain('docx');

    const docxBytes = fs.readFileSync(path.join(ws.root, 'outputs', 'quarterly-report.docx'));
    const zip = await JSZip.loadAsync(docxBytes);
    expect(zip.file('[Content_Types].xml')).not.toBeNull();
    expect(zip.file('word/styles.xml')).not.toBeNull();
    const docXml = await zip.file('word/document.xml')!.async('string');
    expect(docXml).toContain('Q4 Summary');
    expect(docXml).toContain('Highlights');
    expect(docXml).toContain('Launched Desktop');

    const extractedMd = await extractDocxMarkdown(docxBytes);
    expect(extractedMd).toContain('# Q4 Summary');
    expect(extractedMd).toContain('## Highlights');
    expect(extractedMd).toContain('- Launched Desktop');

    const mdRes = await tool._call({
      filename: 'notes.md',
      title: 'Notes',
      sections: [{ heading: 'One', body: 'Body' }],
    });
    expect(mdRes).toContain('# Notes');
    expect(fs.existsSync(path.join(ws.root, 'outputs', 'notes.md'))).toBe(true);
  });

  it('creates a valid OOXML .pptx deck with speaker notes and preserves .md support', async () => {
    const ws = makeWorkspace();
    const tool = new CreatePresentationTool();

    const pptxRes = await tool._call({
      filename: 'pitch.pptx',
      title: 'FlexCrew Pitch',
      slides: [
        { title: 'Problem', bullets: ['Too many disconnected tools'], notes: 'Open with user pain' },
        { title: 'Solution', bullets: ['Unified workspace', 'Local-first privacy'] },
      ],
    });
    expect(pptxRes).toContain('pitch.pptx');
    expect(pptxRes).toContain('2 slides, pptx');

    const pptxBytes = fs.readFileSync(path.join(ws.root, 'outputs', 'pitch.pptx'));
    const zip = await JSZip.loadAsync(pptxBytes);
    expect(zip.file('[Content_Types].xml')).not.toBeNull();
    expect(zip.file('ppt/presentation.xml')).not.toBeNull();
    expect(zip.file('ppt/theme/theme1.xml')).not.toBeNull();

    const slide1 = await zip.file('ppt/slides/slide1.xml')!.async('string');
    expect(slide1).toContain('Problem');
    expect(slide1).toContain('Too many disconnected tools');

    const notes1 = await zip.file('ppt/notesSlides/notesSlide1.xml')!.async('string');
    expect(notes1).toContain('Open with user pain');
    expect(zip.file('ppt/notesSlides/notesSlide2.xml')).toBeNull();

    const extractedSlides = await extractPptxSlides(pptxBytes);
    expect(extractedSlides).toHaveLength(2);
    expect(extractedSlides[0].title).toBe('Problem');
    expect(extractedSlides[0].bullets).toEqual(['Too many disconnected tools']);
    expect(extractedSlides[0].notes).toBe('Open with user pain');
    expect(extractedSlides[1].title).toBe('Solution');

    const mdRes = await tool._call({
      filename: 'outline.md',
      title: 'Outline',
      slides: [{ title: 'Intro', bullets: ['Point A'] }],
    });
    expect(mdRes).toContain('outputs/outline.md');
    expect(fs.existsSync(path.join(ws.root, 'outputs', 'outline.md'))).toBe(true);
  });
});
