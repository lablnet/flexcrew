#!/usr/bin/env python3
"""Extract the reference safety gate's recorded verdicts for Flex Pilot's tests.

Reads clients/brain/gate/tests/fixtures/gate_cases.json from a Freefall
checkout (MIT licensed) as JSON only: nothing from the checkout is imported or
run. Writes the rule-layer cases (rule_check, needs_risk_check with risk
checks on and off, and the confirmations-off verdict) as compact rows:

    [platform, command, gate_held, planned_held, verdict, risk_on, risk_off, confirmations_off]

Usage: python3 -I scripts/freefall-gate-fixture.py <freefall-checkout> rules \
  > packages/core/tests/unit/flexPilot/fixtures/freefall-gate-rule-cases.json
"""

import json
import subprocess
import sys
from pathlib import Path

PLATFORMS = {"macos": "darwin", "windows": "win32", "linux": "linux"}


def main() -> None:
    root = Path(sys.argv[1]).resolve()
    part = sys.argv[2] if len(sys.argv) > 2 else "rules"
    data = json.loads((root / "clients/brain/gate/tests/fixtures/gate_cases.json").read_text(encoding="utf-8"))
    commit = subprocess.run(["git", "-C", str(root), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    header = {
        "source": "Freefall (MIT) clients/brain/gate/tests/fixtures/gate_cases.json",
        "commit": commit,
        "generated_by": data.get("generated_by"),
    }
    if part != "rules":
        raise SystemExit(f"unknown part {part!r}")
    rows = [
        [PLATFORMS[c["p"]], c["c"], c.get("g", []), c.get("h", []), c["v"], c["r"], c["o"], c.get("x")]
        for c in data["cases"]
    ]
    json.dump({**header, "rows": rows}, sys.stdout, ensure_ascii=False, separators=(",", ":"))
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
