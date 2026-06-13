#!/usr/bin/env python3
"""
init_skill.py - Scaffold a new production-ready skill structure.
"""
import os
import sys
import argparse

SKILL_TEMPLATE = """---
name: {name}
description: {desc}
agents: [cowork, coding]
runtime: none
allowed-tools: [read_file, write_file]
---

# {title}

## Purpose & Scope
Detailed overview of when and how to activate this skill.

## Workflow
1. Phase 1: Context assessment.
2. Phase 2: Execution.
3. Phase 3: Verification.

## Rules & Quality Constraints
- Adhere strictly to project conventions.
"""

def main():
    parser = argparse.ArgumentParser(description="Scaffold a new FlexCrew skill.")
    parser.add_argument("name", help="Slug name of skill")
    parser.add_argument("--desc", default="Skill description for progressive discovery", help="Short description")
    parser.add_argument("--base", default=os.environ.get("FLEXCREW_OUTPUT_DIR", "packages/core/skills"), help="Skills base directory")
    args = parser.parse_args()

    skill_dir = os.path.join(args.base, args.name)
    os.makedirs(os.path.join(skill_dir, "tasks"), exist_ok=True)
    os.makedirs(os.path.join(skill_dir, "references"), exist_ok=True)
    os.makedirs(os.path.join(skill_dir, "troubleshooting"), exist_ok=True)
    os.makedirs(os.path.join(skill_dir, "scripts"), exist_ok=True)

    skill_md = os.path.join(skill_dir, "SKILL.md")
    with open(skill_md, "w", encoding="utf-8") as f:
        f.write(SKILL_TEMPLATE.format(name=args.name, desc=args.desc, title=args.name.replace("-", " ").title()))

    print(f"[SUCCESS] Initialized complete skill scaffold at: {skill_dir}")

if __name__ == "__main__":
    main()
