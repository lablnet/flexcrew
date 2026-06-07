#!/usr/bin/env python3
"""Recalculate an XLSX, validate cached results, and publish a new workbook."""
import argparse
import os
from pathlib import Path
import shutil
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "_shared"))
from rendering import office_convert
from audit_sheets import audit_workbook


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input")
    parser.add_argument("--out_dir", "--out-dir", default=os.environ.get("FLEXCREW_OUTPUT_DIR", "."))
    args = parser.parse_args()
    try:
        source = Path(args.input).resolve(strict=True)
        if source.suffix.lower() != ".xlsx":
            raise ValueError("Only .xlsx workbooks are supported; macro workbooks are not converted.")
        destination = Path(args.out_dir).resolve()
        destination.mkdir(parents=True, exist_ok=True)
        target = destination / f"{source.stem}-recalculated.xlsx"
        if target == source:
            raise ValueError("Output must differ from the source workbook.")
        with tempfile.TemporaryDirectory(prefix=".recalc-", dir=destination) as temporary:
            workbook = office_convert(source, Path(temporary), "xlsx:Calc MS Excel 2007 XML")
            errors = audit_workbook(workbook, require_cache=True)
            if errors:
                raise ValueError("Recalculated workbook failed validation: " + "; ".join(errors[:20]))
            staged = Path(temporary) / target.name
            shutil.copyfile(workbook, staged)
            os.replace(staged, target)
        print(f"[OK] Saved recalculated workbook: {target}")
    except Exception as error:
        print(f"[ERROR] {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
