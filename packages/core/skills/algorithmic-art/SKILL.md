---
name: algorithmic-art
description: Generate procedural SVG/Canvas artwork, generative patterns, flow fields, mathematical spirals, tessellations, and visual shaders using deterministic code algorithms. Use when asked to create generative art, branded geometric patterns, abstract vector wallpapers, flow field visualizations, or mathematical diagram art.
agents: [coding, design]
runtime: python
allowed-tools: [read_file, write_file, edit_file, run_skill_script]
---

# Algorithmic Art & Generative Patterns Skill

This skill provides an algorithmic framework for generating publication-ready procedural artwork, deterministic geometric patterns, and vector compositions via Python and SVG/Canvas engines.

---

## 1. Mathematical Paradigms & Algorithms

### 1. Parametric & Trigonometric Curves
- **Lissajous Knots & Figures**: Harmonious wave intersections:
  $$x = A \sin(a t + \delta), \quad y = B \sin(b t)$$
- **Logarithmic & Archimedean Spirals**: Organic growth patterns:
  $$r = a e^{b \theta}$$
- **Hypotrochoids & Epitrochoids**: Complex geometric spirograph patterns created by rolling circles.

### 2. Flow Fields & Vector Particle Trails
- Discrete 2D vector grids where angle $\theta = f(x, y)$ is governed by smooth Perlin or Simplex noise or trigonometric wave interference.
- Tracing massless particles through the grid with variable line weight and opacity to create fluid, topographic visuals.

### 3. Fractals & Recursive Geometry
- **L-Systems (Lindenmayer Systems)**: Formal grammar generating botanical branching, Dragon curves, and Hilbert space-filling curves.
- **Sierpinski Gaskets & Apollonian Gaskets**: Recursive circle packings with conformal circle inversion.
- **Voronoi & Delaunay Tessellations**: Cellular geometric mesh partitioning from scattered Poisson-disc seed points.

---

## 2. Rendering Standards & Architecture

Every generated piece must adhere to strict vector graphic principles:

1. **Clean SVG Structure**:
   - Explicit `xmlns="http://www.w3.org/2000/svg"` and scalable `viewBox="0 0 1200 800"`.
   - Never embed fixed pixel width/height that breaks responsiveness.
2. **Defensive Performance**:
   - Limit total path nodes to < 10,000 to prevent browser GPU rendering stall or PDF rasterizer crashes.
   - Use compound paths (`<path d="M... M... Z">`) rather than thousands of separate `<line>` elements when stroking trails.
3. **Palette & Shading**:
   - Adhere to deliberate palettes: Monochromatic, Complementary, or Spectral gradients via `<linearGradient>` and `<radialGradient>`.
   - Never use random unconstrained RGB values (`rgb(rand, rand, rand)`).

---

## 3. Package Structure & Sub-Playbooks

- **Tasks**:
  - `tasks/generative_canvas.md`: Detailed playbook for authoring procedural canvas routines, seeds, and particle physics.
- **References**:
  - `references/p5_algorithms.md`: Mathematical equations, seed randomization methods, and color theory mappings.
- **Scripts**:
  - `scripts/generate_pattern.py`: Python CLI tool to procedurally generate SVG flow fields and spiral patterns.

---

## 4. Quick Execution (via run_skill_script)

```bash
# Generate a procedural vector flow-field SVG
python packages/core/skills/algorithmic-art/scripts/generate_pattern.py --type flow --seed 42 --out pattern.svg

# Generate a parametric rose curve composition
python packages/core/skills/algorithmic-art/scripts/generate_pattern.py --type spiral --seed 101 --out spiral.svg
```
