# Frontend Web Performance Profiling Playbook

Step-by-step procedure for capturing performance traces, identifying main-thread bottlenecks, and optimizing bundle sizes.

---

## Step 1: Chrome Performance Trace Capture
1. Open DevTools in an incognito window with extensions disabled.
2. Select **CPU: 4x Slowdown** and **Network: Fast 3G** to simulate mobile user constraints.
3. Record a user interaction or page load for 5-10 seconds.

## Step 2: Main Thread Long Task Analysis
- Identify tasks exceeding **50ms** (highlighted with red crosshatch).
- Drill down into the Call Tree: identify un-memoized React re-renders, expensive JSON parsing, or synchronous layout reflows (`offsetHeight` read immediately after DOM write).

## Step 3: Bundle Size Analysis
- Run `pnpm build --report` or source-map-explorer.
- Flag any vendor dependency > 50KB gzipped (e.g. moment.js, un-treeshaken lodash).
- Replace with modular alternatives (e.g. date-fns, native JS methods).
