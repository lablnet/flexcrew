"""Verified Office/PDF rendering; text outlines never substitute for pixels."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


def run_checked(command, timeout=120):
    result = subprocess.run(command, capture_output=True, text=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or result.stdout.strip() or "Conversion failed")


def office_convert(source, output_dir, target_format):
    """Isolate the profile to avoid forwarding conversion to an existing GUI instance."""
    binary = shutil.which("libreoffice") or shutil.which("soffice")
    if not binary:
        raise RuntimeError("Missing LibreOffice: install libreoffice/soffice in the VM.")
    with tempfile.TemporaryDirectory(prefix="flexcrew-office-") as profile:
        run_checked([binary, f"-env:UserInstallation={Path(profile).as_uri()}",
                     "--headless", "--convert-to", target_format, "--outdir",
                     str(output_dir), str(source)])
    target = Path(output_dir) / f"{source.stem}.{target_format.split(':')[0]}"
    if not target.is_file() or target.stat().st_size == 0:
        raise RuntimeError(f"LibreOffice did not create {target.name}.")
    return target


def render_pdf(source, output_dir, dpi=150):
    binary = shutil.which("pdftoppm")
    if binary:
        run_checked([binary, "-png", "-r", str(dpi), str(source), str(Path(output_dir) / "page")])
    else:
        try:
            import fitz
        except ImportError as error:
            raise RuntimeError("Install Poppler (pdftoppm) or the PyMuPDF Python package in the VM.") from error
        try:
            with fitz.open(source) as document:
                for index, page in enumerate(document):
                    page.get_pixmap(dpi=dpi).save(Path(output_dir) / f"page-{index + 1}.png")
        except Exception as error:
            raise RuntimeError(f"PDF rasterization failed: {error}") from error
    pages = sorted(Path(output_dir).glob("page-*.png"))
    if not pages or any(p.read_bytes()[:8] != bytes([137, 80, 78, 71, 13, 10, 26, 10]) for p in pages):
        raise RuntimeError("Rasterizer did not produce valid PNG page previews.")
    return pages


def main(office=False):
    parser = argparse.ArgumentParser(description="Render verified page PNGs; fail if rendering is unavailable.")
    parser.add_argument("input")
    parser.add_argument("--out_dir", "--out-dir", default=os.environ.get("FLEXCREW_OUTPUT_DIR", "."))
    parser.add_argument("--emit_pdf", "--emit-pdf", action="store_true", help="Also keep the converted PDF")
    parser.add_argument("--dpi", type=int, default=150, choices=range(72, 301), metavar="72..300")
    args = parser.parse_args()
    try:
        source = Path(args.input).resolve(strict=True)
        if not source.is_file():
            raise ValueError("Input must be a file")
        destination = Path(args.out_dir).resolve()
        destination.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=".render-", dir=destination) as temporary:
            staging = Path(temporary)
            pdf = office_convert(source, staging, "pdf") if office else source
            pages = render_pdf(pdf, staging, args.dpi)
            if office and args.emit_pdf:
                shutil.copyfile(pdf, destination / pdf.name)
            for page in pages:
                shutil.copyfile(page, destination / page.name)
            print(f"[OK] Rendered {len(pages)} page PNGs in {destination}")
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
        print(f"[ERROR] {error}", file=sys.stderr)
        return 1
    return 0
