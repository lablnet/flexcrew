#!/usr/bin/env python3
"""Render PPTX pages to verified PNGs; conversion failures return nonzero."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "_shared"))
from rendering import main

if __name__ == "__main__":
    sys.exit(main(office=True))
