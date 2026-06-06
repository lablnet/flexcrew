#!/usr/bin/env python3
"""
render_pptx.py - Inspect presentation slides and outline content.
"""
import os
import sys
import argparse

def inspect_pptx(path, out_dir):
    try:
        from pptx import Presentation
    except ImportError:
        print("[WARN] python-pptx not available; fallback review.")
        return

    prs = Presentation(path)
    os.makedirs(out_dir, exist_ok=True)
    summary_path = os.path.join(out_dir, "slide_deck_outline.txt")

    with open(summary_path, "w", encoding="utf-8") as f:
        f.write(f"Slide Deck: {os.path.basename(path)}\n")
        f.write(f"Total Slides: {len(prs.slides)}\n\n")
        for i, slide in enumerate(prs.slides):
            title = "(No Title)"
            if slide.shapes.title and slide.shapes.title.text:
                title = slide.shapes.title.text.strip().replace("\n", " ")
            f.write(f"Slide {i+1}: {title}\n")

    print(f"Deck summary written to: {summary_path}")

def main():
    parser = argparse.ArgumentParser(description="Inspect and summarize PPTX slides.")
    parser.add_argument("input", help="Path to .pptx")
    parser.add_argument("--out_dir", default=os.environ.get("FLEXCREW_OUTPUT_DIR", "."), help="Output directory")
    args = parser.parse_args()

    input_file = os.path.abspath(args.input)
    if not os.path.isfile(input_file):
        sys.stderr.write(f"Error: {args.input} not found\n")
        sys.exit(1)

    inspect_pptx(input_file, args.out_dir)

if __name__ == "__main__":
    main()

