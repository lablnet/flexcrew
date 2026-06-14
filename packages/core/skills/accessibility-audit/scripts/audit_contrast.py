#!/usr/bin/env python3
"""
audit_contrast.py - Precise WCAG 2.1 Color Contrast Ratio Calculator.

Calculates relative luminance and contrast ratios between two hex color codes.
Determines compliance with WCAG Level AA and AAA for normal text, large text, and UI components.
"""

import sys
import argparse
import re

def parse_hex(hex_str):
    hex_clean = hex_str.strip().lstrip("#")
    if len(hex_clean) == 3:
        hex_clean = "".join([c * 2 for c in hex_clean])
    if len(hex_clean) != 6 or not re.match(r"^[0-9a-fA-F]{6}$", hex_clean):
        raise ValueError(f"Invalid hex color: {hex_str}")
    r = int(hex_clean[0:2], 16) / 255.0
    g = int(hex_clean[2:4], 16) / 255.0
    b = int(hex_clean[4:6], 16) / 255.0
    return r, g, b

def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    else:
        return ((c + 0.055) / 1.055) ** 2.4

def relative_luminance(r, g, b):
    r_lin = srgb_to_linear(r)
    g_lin = srgb_to_linear(g)
    b_lin = srgb_to_linear(b)
    return 0.2126 * r_lin + 0.7152 * g_lin + 0.0722 * b_lin

def contrast_ratio(hex1, hex2):
    r1, g1, b1 = parse_hex(hex1)
    r2, g2, b2 = parse_hex(hex2)
    l1 = relative_luminance(r1, g1, b1)
    l2 = relative_luminance(r2, g2, b2)
    lighter = max(l1, l2)
    darker = min(l1, l2)
    return (lighter + 0.05) / (darker + 0.05)

def evaluate_compliance(ratio):
    results = {
        "AA_normal_text (4.5:1)": ratio >= 4.5,
        "AA_large_text (3.0:1)": ratio >= 3.0,
        "AA_ui_components (3.0:1)": ratio >= 3.0,
        "AAA_normal_text (7.0:1)": ratio >= 7.0,
        "AAA_large_text (4.5:1)": ratio >= 4.5
    }
    return results

def main():
    parser = argparse.ArgumentParser(description="Calculate WCAG Color Contrast Ratio between two colors.")
    parser.add_argument("--fg", required=True, help="Foreground color (e.g., '#4F46E5')")
    parser.add_argument("--bg", required=True, help="Background color (e.g., '#FFFFFF')")
    args = parser.parse_args()

    try:
        ratio = contrast_ratio(args.fg, args.bg)
    except Exception as e:
        sys.stderr.write(f"Error: {e}\n")
        sys.exit(1)

    evals = evaluate_compliance(ratio)

    print(f"=== WCAG 2.1 Contrast Audit ===")
    print(f"Foreground: {args.fg}")
    print(f"Background: {args.bg}")
    print(f"Contrast Ratio: {ratio:.2f}:1\n")
    print("Compliance Results:")
    for standard, passed in evals.items():
        status = "[PASS]" if passed else "[FAIL]"
        print(f"  {status} {standard}")

    if not evals["AA_normal_text (4.5:1)"]:
        sys.exit(2)

if __name__ == "__main__":
    main()

