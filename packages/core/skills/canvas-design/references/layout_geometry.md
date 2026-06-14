# Layout Geometry & SVG Poster Templates

## Minimalist Corporate Poster Template (SVG 1200x1600)

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1600" width="100%" height="100%">
  <!-- Background -->
  <rect width="100%" height="100%" fill="#F8FAFC" />

  <!-- Structural Grid Accent -->
  <line x1="80" y1="200" x2="1120" y2="200" stroke="#E2E8F0" stroke-width="2" />
  <line x1="80" y1="1400" x2="1120" y2="1400" stroke="#E2E8F0" stroke-width="2" />

  <!-- Category Kicker -->
  <text x="80" y="160" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="700" fill="#4F46E5" letter-spacing="4">
    ANNUAL RESEARCH REPORT • 2026
  </text>

  <!-- Main Display Title -->
  <text x="80" y="280" font-family="system-ui, -apple-system, sans-serif" font-size="64" font-weight="800" fill="#0F172A">
    The Future of Autonomous
  </text>
  <text x="80" y="360" font-family="system-ui, -apple-system, sans-serif" font-size="64" font-weight="800" fill="#0F172A">
    Agentic Workflows
  </text>

  <!-- 3-Column Metric Cards -->
  <g transform="translate(80, 500)">
    <!-- Card 1 -->
    <rect x="0" y="0" width="320" height="220" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1" />
    <text x="32" y="80" font-family="sans-serif" font-size="48" font-weight="800" fill="#4F46E5">+340%</text>
    <text x="32" y="130" font-family="sans-serif" font-size="16" font-weight="600" fill="#64748B">Productivity Lift</text>
    <text x="32" y="160" font-family="sans-serif" font-size="14" fill="#94A3B8">Across engineering cycles</text>

    <!-- Card 2 -->
    <rect x="360" y="0" width="320" height="220" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1" />
    <text x="392" y="80" font-family="sans-serif" font-size="48" font-weight="800" fill="#0F172A">99.8%</text>
    <text x="392" y="130" font-family="sans-serif" font-size="16" font-weight="600" fill="#64748B">Task Accuracy</text>
    <text x="392" y="160" font-family="sans-serif" font-size="14" fill="#94A3B8">With VM sandbox verification</text>

    <!-- Card 3 -->
    <rect x="720" y="0" width="320" height="220" rx="16" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1" />
    <text x="752" y="80" font-family="sans-serif" font-size="48" font-weight="800" fill="#10B981">0.14s</text>
    <text x="752" y="130" font-family="sans-serif" font-size="16" font-weight="600" fill="#64748B">Tool Latency</text>
    <text x="752" y="160" font-family="sans-serif" font-size="14" fill="#94A3B8">Zero IPC overhead</text>
  </g>
</svg>
```
