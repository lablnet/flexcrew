"""PR regressions using only the standard library."""
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
import zipfile

SKILLS = Path(__file__).resolve().parents[2] / 'skills'


class ReviewRegressions(unittest.TestCase):
    def test_redaction_covers_split_runs_secondary_parts_and_namespaces(self):
        redact = runpy.run_path(str(SKILLS / 'docx/scripts/redact_docx.py'))['redact_file']
        with tempfile.TemporaryDirectory() as temporary:
            source, output = Path(temporary) / 'source.docx', Path(temporary) / 'redacted.docx'
            body = ('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
                    'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:w14="urn:fixture" mc:Ignorable="w14">'
                    '<w:body><w:p><w:r><w:t>Contact alice@</w:t></w:r><w:r><w:t>example.com now.</w:t></w:r></w:p>'
                    '<w:p><w:r><w:t>Call 555-</w:t></w:r><w:r><w:t>123-4567 today.</w:t></w:r></w:p></w:body></w:document>')
            header = '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>bob@example.com</w:t></w:r></w:p></w:hdr>'
            with zipfile.ZipFile(source, 'w') as archive:
                archive.writestr('word/document.xml', body)
                archive.writestr('word/header2.xml', header)
                archive.writestr('word/_rels/document.xml.rels', '<Relationships><Relationship Target="mailto:bob@example.com" /></Relationships>')
            redact(source, output, True, True)
            with zipfile.ZipFile(output) as archive:
                document = archive.read('word/document.xml')
                visible = ''.join(ET.fromstring(document).itertext())
                self.assertNotIn('alice@example.com', visible)
                self.assertNotIn('555-123-4567', visible)
                self.assertIn('Contact [REDACTED EMAIL] now.', visible)
                self.assertIn('xmlns:w14="urn:fixture"', document.decode())
                self.assertNotIn('bob@example.com', archive.read('word/header2.xml').decode())
                self.assertNotIn('bob@example.com', archive.read('word/_rels/document.xml.rels').decode())

    def test_failed_redaction_preserves_prior_output(self):
        redact = runpy.run_path(str(SKILLS / 'docx/scripts/redact_docx.py'))['redact_file']
        with tempfile.TemporaryDirectory() as temporary:
            source, output = Path(temporary) / 'source.docx', Path(temporary) / 'result.docx'
            output.write_bytes(b'previous verified output')
            with zipfile.ZipFile(source, 'w') as archive:
                archive.writestr('word/document.xml', '<broken>')
            with self.assertRaises(Exception):
                redact(source, output, True, False)
            self.assertEqual(output.read_bytes(), b'previous verified output')
            with zipfile.ZipFile(source, 'w') as archive:
                archive.writestr('word/embeddings/private.bin', b'embedded content')
            with self.assertRaisesRegex(ValueError, 'separate redaction'):
                redact(source, output, True, False)
            self.assertEqual(output.read_bytes(), b'previous verified output')

    def test_default_outputs_use_the_runner_directory(self):
        cases = [
            ('algorithmic-art/scripts/generate_pattern.py', [], 'art.svg'),
            ('docx/scripts/create_docx.py', ['--content', 'Fixture document'], 'output.docx'),
            ('csv-json-tools/scripts/convert_validate.py', ['input.csv', '--to', 'json'], 'input.json'),
            ('skill-creator/scripts/init_skill.py', ['fixture'], 'fixture/SKILL.md'),
        ]
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'input.csv').write_text('name,value\nfixture,1\n')
            for index, (script, args, expected) in enumerate(cases):
                output = root / f'run-{index}'
                output.mkdir()
                result = subprocess.run([sys.executable, '-B', str(SKILLS / script), *args], cwd=root,
                                        env={**os.environ, 'FLEXCREW_OUTPUT_DIR': str(output)}, capture_output=True, text=True, timeout=30)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertTrue((output / expected).is_file(), script)
            self.assertFalse((root / 'art.svg').exists())
            self.assertFalse((root / 'output.docx').exists())


if __name__ == '__main__':
    unittest.main()
