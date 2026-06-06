---
name: performance-audit
description: Web and application performance auditing, Core Web Vitals optimization (LCP, INP, CLS), JS bundle size reduction, memory leak detection, and network waterfall analysis. Use when diagnosing slow page loads, profiling React rendering lag, or reducing frontend asset bloat.
agents: [coding, cowork]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Web Performance & Core Web Vitals Audit Skill

Provides an institutional methodology for profiling, diagnosing, and optimizing web application responsiveness, asset delivery, and frontend execution speed.

---

## 1. Core Web Vitals Thresholds (Google 2024 Standards)

| Metric | Target (Good) | Needs Improvement | Poor | Primary Causes |
|---|---|---|---|---|
| **LCP (Largest Contentful Paint)** | $\le 2.5	ext{s}$ | $2.5	ext{s} - 4.0	ext{s}$ | $> 4.0	ext{s}$ | Unoptimized hero images, render-blocking CSS/JS, slow TTFB |
| **INP (Interaction to Next Paint)** | $\le 200	ext{ms}$ | $200	ext{ms} - 500	ext{ms}$ | $> 500	ext{ms}$ | Heavy main-thread JS execution, long tasks (>50ms), un-debounced inputs |
| **CLS (Cumulative Layout Shift)** | $\le 0.1$ | $0.1 - 0.25$ | $> 0.25$ | Images/ads without explicit dimensions (`width`/`height`), dynamic font swap |

---

## 2. Package Structure
- `tasks/perf_profiling.md`: Profiling procedure using Chrome DevTools Performance panel and Lighthouse.
- `references/web_vitals_thresholds.md`: Optimization strategies for bundle splitting, lazy loading, and caching.
