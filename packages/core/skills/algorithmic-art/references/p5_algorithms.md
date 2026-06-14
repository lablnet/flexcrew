# Generative Algorithms & Math Reference

- **Perlin / Simplex Noise**: Smooth continuous pseudo-random vector fields for flow fields.
- **Parametric Curves**: Lissajous knots, hypotrochoids, rose curves ($r = a \cos(k \theta)$).
- **Voronoi Diagrams**: Planar partitioning based on Euclidean distance to seed points.

## Advanced Procedural Formulas & Implementation

### 1. Vector Flow Fields
- Angle calculation: $\theta(x, y) = \text{noise}(x \cdot \text{scale}, y \cdot \text{scale}) \cdot 2\pi$.
- Particle motion: $x_{t+1} = x_t + v \cdot \cos(\theta)$, $y_{t+1} = y_t + v \cdot \sin(\theta)$.
- Damping: Decrement particle velocity as it nears canvas boundaries.

### 2. Parametric Rose Curves (Rhodonea)
- Polar equation: $r = a \cos(k \theta)$ or $r = a \sin(k \theta)$.
- If $k = n / d$ is rational, the curve closes at $\theta = \pi d$ if $n \cdot d$ is odd, and $\theta = 2\pi d$ if $n \cdot d$ is even.

### 3. Harmonic Lissajous Figures
- $x = A \sin(a t + \delta), \quad y = B \sin(b t)$.
- Adjust ratio $a/b$ to produce open vs closed knot topologies.
