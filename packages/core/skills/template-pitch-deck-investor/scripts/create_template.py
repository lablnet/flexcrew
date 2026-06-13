#!/usr/bin/env python3
"""Create the template-pitch-deck-investor starter from explicit user-provided JSON."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "_shared"))
from template_starters import main
if __name__ == "__main__":
    sys.exit(main("template-pitch-deck-investor"))
