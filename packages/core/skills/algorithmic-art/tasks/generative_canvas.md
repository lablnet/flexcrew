# Generative Art Canvas & SVG Playbook

This playbook provides actionable patterns for engineering deterministic, reproducible procedural graphics.

---

## 1. Deterministic Seeding Protocol

Generative systems must produce reproducible results from an explicit integer seed.

```python
import random
import math

class PRNG:
    """Linear Congruential Generator (LCG) for deterministic cross-platform seeding."""
    def __init__(self, seed: int):
        self.state = seed & 0xFFFFFFFF

    def next_float(self) -> float:
        self.state = (1664525 * self.state + 1013904223) & 0xFFFFFFFF
        return self.state / 0xFFFFFFFF
```

---

## 2. Flow Field Vector Generation

1. **Grid Setup**: Divide the coordinate space (e.g., 1200x800) into a discrete grid of cells (e.g., 20x20px).
2. **Angle Field**: Compute the vector angle for each coordinate $(x, y)$ using a trigonometric field function:
   $$\theta(x, y) = \sin(x \cdot \text{scale}_x) + \cos(y \cdot \text{scale}_y)$$
3. **Particle Integration**:
   - Spawn $N$ particles randomly across the canvas.
   - For each particle, step forward by $\Delta t$ in the direction of the local grid vector $(\cos\theta, \sin\theta)$.
   - Record coordinates along the path and connect into an SVG `<path>` element.
   - Terminate paths that exit canvas bounds or exceed maximum step counts (e.g., 150 steps).

---

## 3. Parametric Curve Generation

Generate complex floral and spirograph curves by stepping parameter $t \in [0, 2\pi k]$:

```python
def generate_rose_curve(petals=7, d=4, points=1000, radius=350, cx=600, cy=400):
    k = petals / d
    path_segments = []
    for i in range(points):
        theta = (i / points) * (2 * math.pi * d)
        r = radius * math.cos(k * theta)
        x = cx + r * math.cos(theta)
        y = cy + r * math.sin(theta)
        cmd = "M" if i == 0 else "L"
        path_segments.append(f"{cmd} {x:.2f} {y:.2f}")
    path_segments.append("Z")
    return " ".join(path_segments)
```
