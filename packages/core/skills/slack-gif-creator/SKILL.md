---
name: slack-gif-creator
description: Plan and optimize a short looping GIF for Slack, checking frame count, dimensions, palette, and output size with available media tooling.
agents: [design]
runtime: none
allowed-tools: [read_file, write_file, edit_file]
---

# Lightweight Animated GIF Optimization for Slack Skill


## Workflow

1. Read tasks/gif_optimization.md and establish the animation, dimensions, and target size.
2. Use installed media tooling only when permitted by the active role; otherwise request Cowork or Build for encoding.
3. Inspect the loop and actual file size. This guide does not supply an animation engine or send anything to Slack.

## 2. Package Structure
- `tasks/gif_optimization.md`: Primary step-by-step task playbook.
- `references/`: Supporting rubrics, schemas, and specifications.
