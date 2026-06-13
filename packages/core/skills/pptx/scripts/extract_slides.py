#!/usr/bin/env python3
"""
extract_slides.py - Extract slide text, titles, notes, and shape metadata from .pptx presentations.
"""
import os
import sys
import json
import argparse

def extract(path):
    try:
        from pptx import Presentation
    except ImportError:
        print("[WARN] python-pptx not available in current environment.")
        return

    prs = Presentation(path)
    slides_data = []

    for idx, slide in enumerate(prs.slides):
        title = slide.shapes.title.text if slide.shapes.title else f"Slide {idx + 1}"
        notes = ""
        if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
            notes = slide.notes_slide.notes_text_frame.text.strip()

        texts = []
        for shape in slide.shapes:
            if shape.has_text_frame and shape != slide.shapes.title:
                text = shape.text_frame.text.strip()
                if text:
                    texts.append(text)

        slides_data.append({
            "slide_number": idx + 1,
            "title": title,
            "content": texts,
            "notes": notes
        })

    print(json.dumps(slides_data, indent=2))

def main():
    parser = argparse.ArgumentParser(description="Extract slide text and notes from PPTX.")
    parser.add_argument("input", help="Path to .pptx file")
    args = parser.parse_args()

    input_file = os.path.abspath(args.input)
    if not os.path.isfile(input_file):
        sys.stderr.write(f"Error: {args.input} not found\n")
        sys.exit(1)

    extract(input_file)

if __name__ == "__main__":
    main()
