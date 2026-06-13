# Isolation requirements for an embedded HTML viewer

Use `sandbox="allow-scripts"` without `allow-same-origin`, popups, forms, or top navigation. Sandboxing does not disable network requests: independently enforce a CSP blocking external resources and connections. Do not expose Node, preload, IPC, or workspace credentials to artifact content.

These are implementation requirements for a future viewer. The current artifact pane does not embed interactive HTML; do not describe external opening as isolated execution.
