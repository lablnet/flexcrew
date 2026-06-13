"""CLI contracts and failure handling; real engine smoke tests run when dependencies exist."""
import base64
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

SKILLS = Path(__file__).resolve().parents[2] / 'skills'
sys.path.insert(0, str(SKILLS / '_shared'))
sys.path.insert(0, str(SKILLS / 'xlsx/scripts'))
import rendering
import recalc_sheets
import template_starters
from audit_sheets import audit_workbook

HAS_PDF_RENDERER = bool(shutil.which('pdftoppm') or importlib.util.find_spec('fitz'))

PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK1cAAAAASUVORK5CYII=')


class ArtifactContracts(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='flexcrew-artifact-test-')
        self.root = Path(self.temporary.name)

    def tearDown(self):
        self.temporary.cleanup()

    def cli(self, skill, script, *args, environment=None):
        return subprocess.run([sys.executable, str(SKILLS / skill / 'scripts' / script), *map(str, args)],
                              capture_output=True, text=True, timeout=30,
                              env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1', **(environment or {})})

    def test_real_docx_creation_and_missing_input_failure(self):
        output = self.root / 'proposal.docx'
        result = self.cli('docx', 'create_docx.py', '--title', 'Proposal', '--content', 'Verified test content', '--out', output)
        self.assertEqual(result.returncode, 0, result.stderr)
        with zipfile.ZipFile(output) as archive:
            self.assertIn('Verified test content', archive.read('word/document.xml').decode())
        failed = self.cli('docx', 'create_docx.py', '--input', self.root / 'missing.md', '--out', output)
        self.assertNotEqual(failed.returncode, 0)

    def test_renderers_fail_instead_of_returning_text_fallbacks(self):
        for skill in ('docx', 'pptx', 'xlsx', 'pdf'):
            source = self.root / f'input.{skill}'
            source.write_bytes(b'test fixture')
            output = self.root / skill
            result = self.cli(skill, f'render_{skill}.py', source, '--out_dir', output, environment={'PATH': ''})
            self.assertNotEqual(result.returncode, 0, result.stdout)
            self.assertIn('[ERROR]', result.stderr)
            self.assertFalse(list(output.glob('*.png')))
            self.assertFalse(list(output.glob('*.txt')))

    def test_office_conversion_uses_actual_basename_and_isolated_profile(self):
        source = self.root / "client's budget.xlsx"
        source.write_bytes(b'fixture')
        def convert(command, **kwargs):
            (self.root / "client's budget.pdf").write_bytes(b'%PDF-test')
        with patch.object(rendering.shutil, 'which', return_value='/vm/bin/soffice'), patch.object(rendering, 'run_checked', side_effect=convert) as run:
            output = rendering.office_convert(source, self.root, 'pdf')
            self.assertEqual(output.name, "client's budget.pdf")
            self.assertIn(str(source), run.call_args.args[0])
            self.assertTrue(any(arg.startswith('-env:UserInstallation=file:') for arg in run.call_args.args[0]))

    def test_silent_conversion_without_output_is_failure(self):
        source = self.root / 'input.docx'
        with patch.object(rendering.shutil, 'which', return_value='soffice'), patch.object(rendering, 'run_checked'):
            with self.assertRaisesRegex(RuntimeError, 'did not create'):
                rendering.office_convert(source, self.root, 'pdf')

    def test_page_renderer_validates_output_signature(self):
        def raster(command, **kwargs):
            (self.root / 'page-1.png').write_bytes(PNG)
        with patch.object(rendering.shutil, 'which', return_value='pdftoppm'), patch.object(rendering, 'run_checked', side_effect=raster):
            pages = rendering.render_pdf(self.root / 'input.pdf', self.root)
            self.assertEqual(len(pages), 1)
        (self.root / 'page-1.png').write_text('not a png')
        with patch.object(rendering.shutil, 'which', return_value='pdftoppm'), patch.object(rendering, 'run_checked'):
            with self.assertRaisesRegex(RuntimeError, 'valid PNG'):
                rendering.render_pdf(self.root / 'input.pdf', self.root)

    def test_recalculation_publishes_xlsx_and_preserves_source(self):
        source = self.root / 'budget.xlsx'
        source.write_bytes(b'original workbook')
        output = self.root / 'result'
        def convert(source, staging, target):
            file = staging / source.name
            file.write_bytes(b'recalculated workbook')
            return file
        with patch.object(sys, 'argv', ['recalc', str(source), '--out_dir', str(output)]), \
             patch.object(recalc_sheets, 'office_convert', side_effect=convert), \
             patch.object(recalc_sheets, 'audit_workbook', return_value=[]):
            self.assertEqual(recalc_sheets.main(), 0)
        self.assertEqual(source.read_bytes(), b'original workbook')
        self.assertEqual((output / 'budget-recalculated.xlsx').read_bytes(), b'recalculated workbook')

    def test_failed_cache_audit_preserves_previous_output(self):
        source = self.root / 'budget.xlsx'
        source.write_bytes(b'input')
        target = self.root / 'budget-recalculated.xlsx'
        target.write_bytes(b'previous verified workbook')
        with patch.object(sys, 'argv', ['recalc', str(source), '--out_dir', str(self.root)]), \
             patch.object(recalc_sheets, 'office_convert', return_value=source), \
             patch.object(recalc_sheets, 'audit_workbook', return_value=['Budget!B2: #DIV/0!']):
            self.assertEqual(recalc_sheets.main(), 1)
        self.assertEqual(target.read_bytes(), b'previous verified workbook')

    def test_currency_rounding_is_decimal(self):
        self.assertEqual(str(template_starters.money('1.005')), '1.01')

    @unittest.skipUnless(importlib.util.find_spec('openpyxl'), 'VM smoke test needs openpyxl')
    def test_budget_generator_formulas_and_literal_user_text(self):
        from openpyxl import load_workbook
        output = self.root / 'budget.xlsx'
        template_starters.budget({'currency': 'PKR', 'period': 'test', 'categories': [
            {'name': '=HYPERLINK("https://example.com")', 'budget': 100, 'actual': 80}]}, output)
        workbook = load_workbook(output)
        self.assertEqual(workbook['Budget']['A2'].data_type, 's')
        self.assertEqual(workbook['Budget']['D2'].value, '=C2-B2')
        self.assertEqual(workbook['Budget']['B3'].value, '=SUM(B2:B2)')
        workbook.close()

    @unittest.skipUnless(importlib.util.find_spec('openpyxl'), 'VM smoke test needs openpyxl')
    def test_tracker_validates_dates_and_keeps_user_text_literal(self):
        from openpyxl import load_workbook
        sample = json.loads((SKILLS / 'template-project-tracker/assets/sample_input.json').read_text())
        sample['tasks'][0]['task'] = '=HYPERLINK("https://example.com")'
        output = self.root / 'tracker.xlsx'
        template_starters.tracker(sample, output)
        workbook = load_workbook(output)
        self.assertEqual(workbook['Milestones']['B2'].data_type, 's')
        self.assertEqual(workbook['Milestones']['G2'].number_format, '0%')
        workbook.close()
        sample['tasks'][0]['due_date'] = '2025-01-01'
        with self.assertRaisesRegex(ValueError, 'precedes'):
            template_starters.tracker(sample, output)

    @unittest.skipUnless(importlib.util.find_spec('openpyxl'), 'VM smoke test needs openpyxl')
    def test_audit_rejects_uncalculated_formulas_and_cached_excel_errors(self):
        from openpyxl import Workbook
        workbook = Workbook()
        workbook.active['A1'] = '=1/0'
        output = self.root / 'uncalculated.xlsx'
        workbook.save(output)
        self.assertTrue(any('missing cached result' in error for error in audit_workbook(output, require_cache=True)))
        # Model a real calculation-engine error cache in an OOXML fixture.
        import xml.etree.ElementTree as ET
        namespace = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
        with zipfile.ZipFile(output) as source:
            entries = {name: source.read(name) for name in source.namelist()}
        document = ET.fromstring(entries['xl/worksheets/sheet1.xml'])
        cell = document.find('.//s:c', namespace)
        cell.set('t', 'e')
        cell.find('s:v', namespace).text = '#DIV/0!'
        entries['xl/worksheets/sheet1.xml'] = ET.tostring(document)
        with zipfile.ZipFile(output, 'w') as destination:
            for name, content in entries.items():
                destination.writestr(name, content)
        self.assertTrue(any('A1: #DIV/0!' in error for error in audit_workbook(output, require_cache=True)))

    @unittest.skipUnless(importlib.util.find_spec('openpyxl'), 'VM smoke test needs openpyxl')
    def test_explicit_empty_string_caches_are_valid_but_absent_caches_are_not(self):
        from openpyxl import Workbook
        import xml.etree.ElementTree as ET
        namespace = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
        for cell_type, has_value, value, valid in [('str', True, '', True), ('n', True, '', False),
                                                  ('str', False, '', False), ('n', True, '0', True),
                                                  ('b', True, '0', True)]:
            with self.subTest(cell_type=cell_type, has_value=has_value, value=value):
                output = self.root / 'formula-cache.xlsx'
                workbook = Workbook()
                workbook.active['A1'] = '=""'
                workbook.save(output)
                with zipfile.ZipFile(output) as source:
                    entries = {name: source.read(name) for name in source.namelist()}
                document = ET.fromstring(entries['xl/worksheets/sheet1.xml'])
                cell = document.find('.//s:c', namespace)
                cell.set('t', cell_type)
                cached = cell.find('s:v', namespace)
                if has_value:
                    cached.text = value
                else:
                    cell.remove(cached)
                entries['xl/worksheets/sheet1.xml'] = ET.tostring(document)
                with zipfile.ZipFile(output, 'w') as destination:
                    for name, content in entries.items():
                        destination.writestr(name, content)
                self.assertEqual(audit_workbook(output, require_cache=True) == [], valid)

    @unittest.skipUnless(importlib.util.find_spec('fitz'), 'PDF backend smoke test needs PyMuPDF')
    def test_real_pdf_renderer_produces_page_pixels_without_poppler(self):
        import fitz
        source = self.root / 'source.pdf'
        with fitz.open() as document:
            for number in range(2):
                page = document.new_page(width=216, height=144)
                page.insert_text((12, 36), f'Verified PDF page {number + 1}')
            document.save(source)
        output = self.root / 'pdf-pages'
        result = self.cli('pdf', 'render_pdf.py', source, '--out_dir', output, environment={'PATH': ''})
        self.assertEqual(result.returncode, 0, result.stderr)
        pages = sorted(output.glob('page-*.png'))
        self.assertEqual(len(pages), 2)
        image = fitz.Pixmap(pages[0])
        self.assertEqual((image.width, image.height), (450, 300))
        self.assertTrue(any(channel < 200 for channel in image.samples))

    @unittest.skipUnless(importlib.util.find_spec('docx'), 'VM smoke test needs python-docx')
    def test_invoice_generator_totals(self):
        from docx import Document
        sample = json.loads((SKILLS / 'template-invoice/assets/sample_input.json').read_text())
        output = self.root / 'invoice.docx'
        template_starters.invoice(sample, output)
        self.assertIn('Total payable: PKR 100.00', '\n'.join(p.text for p in Document(output).paragraphs))

    @unittest.skipUnless(importlib.util.find_spec('pptx'), 'VM smoke test needs python-pptx')
    def test_pitch_generator_preserves_notes_and_slide_count(self):
        from pptx import Presentation
        sample = json.loads((SKILLS / 'template-pitch-deck-investor/assets/sample_input.json').read_text())
        output = self.root / 'pitch.pptx'
        template_starters.pitch(sample, output)
        presentation = Presentation(output)
        self.assertEqual(len(presentation.slides), 10)
        self.assertIn('real sources', presentation.slides[0].notes_slide.notes_text_frame.text)

    @unittest.skipUnless(importlib.util.find_spec('docx') and (shutil.which('libreoffice') or shutil.which('soffice')) and HAS_PDF_RENDERER, 'Real rendering smoke test needs python-docx, LibreOffice and a PDF renderer')
    def test_real_office_rendering(self):
        source = self.root / 'report.docx'
        self.assertEqual(self.cli('docx', 'create_docx.py', '--title', 'Render smoke', '--out', source).returncode, 0)
        output = self.root / 'previews'
        result = self.cli('docx', 'render_docx.py', source, '--out_dir', output, '--emit_pdf')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(list(output.glob('page-*.png')))
        self.assertTrue((output / 'report.pdf').is_file())

    @unittest.skipUnless(importlib.util.find_spec('openpyxl') and (shutil.which('libreoffice') or shutil.which('soffice')) and HAS_PDF_RENDERER, 'Workbook round-trip needs openpyxl, LibreOffice and a PDF renderer')
    def test_real_workbook_recalculation_and_rendering(self):
        from openpyxl import load_workbook
        source = self.root / 'budget.xlsx'
        template_starters.budget({'currency': 'PKR', 'period': 'test', 'categories': [{'name': 'Services', 'budget': 100, 'actual': 80}]}, source)
        output = self.root / 'calculated'
        result = self.cli('xlsx', 'recalc_sheets.py', source, '--out_dir', output)
        self.assertEqual(result.returncode, 0, result.stderr)
        final = output / 'budget-recalculated.xlsx'
        workbook = load_workbook(final, data_only=True)
        self.assertEqual(workbook['Budget']['D2'].value, -20)
        self.assertEqual(workbook['Budget']['E2'].value, -0.2)
        workbook.close()
        self.assertEqual(audit_workbook(final, require_cache=True), [])
        previews = self.root / 'workbook-pages'
        result = self.cli('xlsx', 'render_xlsx.py', final, '--out_dir', previews)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(list(previews.glob('page-*.png')))

    @unittest.skipUnless(importlib.util.find_spec('pptx') and (shutil.which('libreoffice') or shutil.which('soffice')) and HAS_PDF_RENDERER, 'Slide round-trip needs python-pptx, LibreOffice and a PDF renderer')
    def test_real_slide_rendering(self):
        source = self.root / 'deck.pptx'
        template_starters.pitch({'slides': [{'title': 'Smoke test', 'bullets': ['Visible content'], 'notes': 'Test notes'}]}, source)
        previews = self.root / 'slide-pages'
        result = self.cli('pptx', 'render_pptx.py', source, '--out_dir', previews)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(len(list(previews.glob('page-*.png'))), 1)


if __name__ == '__main__':
    unittest.main()
