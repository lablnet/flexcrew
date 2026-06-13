#!/usr/bin/env python3
"""
generate_pattern.py - Procedural SVG Art & Geometric Pattern Generator.
"""

import sys
import os
import math
import random
import argparse

def generate_flow_field(width=1200, height=800, seed=42, num_particles=400, steps=80):
    random.seed(seed)
    lines = []
    lines.append(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="100%" height="100%">')
    lines.append('  <rect width="100%" height="100%" fill="#0F172A" />')
    lines.append('  <defs>')
    lines.append('    <linearGradient id="artGrad" x1="0%" y1="0%" x2="100%" y2="100%">')
    lines.append('      <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.6"/>')
    lines.append('      <stop offset="50%" stop-color="#818CF8" stop-opacity="0.8"/>')
    lines.append('      <stop offset="100%" stop-color="#C084FC" stop-opacity="0.7"/>')
    lines.append('    </linearGradient>')
    lines.append('  </defs>')
    lines.append('  <g stroke="url(#artGrad)" fill="none" stroke-width="1.2" stroke-linecap="round">')

    grid_scale = 0.005
    for _ in range(num_particles):
        x = random.uniform(50, width - 50)
        y = random.uniform(50, height - 50)
        pts = [f"M {x:.1f} {y:.1f}"]
        for _ in range(steps):
            angle = (math.sin(x * grid_scale) + math.cos(y * grid_scale)) * math.pi * 2
            x += math.cos(angle) * 4.0
            y += math.sin(angle) * 4.0
            if x < 0 or x > width or y < 0 or y > height:
                break
            pts.append(f"L {x:.1f} {y:.1f}")
        if len(pts) > 5:
            lines.append(f'    <path d="{" ".join(pts)}" />')

    lines.append('  </g>')
    lines.append('</svg>')
    return "\n".join(lines)

def generate_spiral(width=1200, height=800, seed=42):
    random.seed(seed)
    lines = []
    lines.append(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="100%" height="100%">')
    lines.append('  <rect width="100%" height="100%" fill="#090D16" />')
    lines.append('  <g stroke="#38BDF8" fill="none" stroke-width="1.0" opacity="0.85">')

    cx, cy = width / 2, height / 2
    for ring in range(12):
        petals = 5 + ring
        pts = []
        for i in range(720):
            theta = (i / 720.0) * math.pi * 4
            r = (25 * ring) + 40 * math.sin(petals * theta / 2)
            x = cx + r * math.cos(theta)
            y = cy + r * math.sin(theta)
            cmd = "M" if i == 0 else "L"
            pts.append(f"{cmd} {x:.1f} {y:.1f}")
        lines.append(f'    <path d="{" ".join(pts)}" stroke="hsl({180 + ring * 12}, 85%, 65%)" />')

    lines.append('  </g>')
    lines.append('</svg>')
    return "\n".join(lines)

def main():
    parser = argparse.ArgumentParser(description="Generate procedural SVG art.")
    parser.add_argument("--type", choices=["flow", "spiral"], default="flow", help="Pattern archetype")
    parser.add_argument("--seed", type=int, default=42, help="RNG seed")
    parser.add_argument("--out", default=os.path.join(os.environ.get("FLEXCREW_OUTPUT_DIR", "."), "art.svg"), help="Output SVG filepath")
    args = parser.parse_args()

    if args.type == "flow":
        svg_data = generate_flow_field(seed=args.seed)
    else:
        svg_data = generate_spiral(seed=args.seed)

    with open(args.out, "w", encoding="utf-8") as f:
        f.write(svg_data)
    print(f"[SUCCESS] Procedural artwork generated: {args.out}")

if __name__ == "__main__":
    main()

