#!/usr/bin/env python3
"""
validate_skill.py - Lint and validate an Agent Skill package against specification.
"""
import os
import sys
import argparse
import re

def validate_skill(path):
    skill_md = os.path.join(path, "SKILL.md")
    if not os.path.isfile(skill_md):
        print(f"[FAIL] Missing SKILL.md in {path}")
        return False

    with open(skill_md, "r", encoding="utf-8") as f:
        content = f.read()

    match = re.match(r"^---\s*\n(.*?)\n---\s*\n", content, re.DOTALL)
    if not match:
        print(f"[FAIL] Missing YAML frontmatter in {skill_md}")
        return False

    fm = match.group(1)
    if "name:" not in fm or "description:" not in fm:
        print(f"[FAIL] Frontmatter must define name: and description:")
        return False

    print(f"[PASS] {os.path.basename(path)} satisfies skill structure.")
    return True

def main():
    parser = argparse.ArgumentParser(description="Validate skill directory.")
    parser.add_argument("path", help="Path to skill folder")
    args = parser.parse_args()
    if not validate_skill(args.path):
        sys.exit(1)

if __name__ == "__main__":
    main()
