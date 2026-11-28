#!/usr/bin/env python3
"""Extract the reference safety gate's recorded verdicts for Flex Pilot's tests.

Reads clients/brain/gate/tests/fixtures/gate_cases.json from the Flex Pilot
reference checkout (MIT licensed) as JSON only: nothing from the checkout is
imported or run. Two parts:

`rules`: the rule-layer cases (rule_check, needs_risk_check with risk checks
on and off, and the confirmations-off verdict) as compact rows:

    [platform, command, gate_held, planned_held, verdict, risk_on, risk_off, confirmations_off]

`texts`: the typed-text deny verdicts as rows

    [text, flags, normalized?]

where flags bit 0 is DENY_TEXT on normalize_for_deny(text), bit 1 is
windows_deny(text), and the third element is normalize_for_deny(text), present
only when it differs from the text. Written under `texts`, `probes` and `fuzz`.
Every probe and every fuzz case is kept, with the reference Python's \\w and
\\s tables, its IGNORECASE folds, and the adversarial prefixes and units of
clients/brain/gate/tests/fixtures/backtracking.json. The reference's full `texts` list is
about 5 MB, so a deterministic subset is kept:

- every text of at most 200 code points with a flag set (the ones a rule
  denies: about 11,700 rows, all of them);
- of the other texts of at most 200 code points, a seeded sample: one in eight
  of those whose normalized form differs, one in twenty of the rest;
- a seeded sample of 4 longer texts (adversarial repeats up to the
  2,000-character cap; they are large).

The sample is drawn with random.Random(SEED) over the reference's own order,
so the same checkout always gives the same file (about 1.5 MB). The texts
part is written with every non-ASCII character escaped: the texts hold
invisible characters (U+2028, U+0085, U+FEFF) that editors and formatters
would otherwise rewrite.

The reference names its own agent in commands ("<name> run --live") and in
verdict reasons. Every case is written with FlexCrew's name instead: the
reference's package name (read from the checkout, the one package under src/)
becomes `flexcrew` letter by letter with each letter's case kept, also across
'' or "" between letters, and "starts another <Name> agent" becomes "starts
another Flex Pilot agent". Both names are eight letters, so positions do not
move. A text row whose normalized form names the agent a different number of
times than the text (an escape that spells it) is left out, and so is a rule
row whose agent verdict the renamed command no longer shows.

Usage: python3 -I scripts/pilot-gate-fixture.py <reference-checkout> rules \
  > packages/core/tests/unit/flexPilot/fixtures/pilot-gate-rule-cases.json
       python3 -I scripts/pilot-gate-fixture.py <reference-checkout> texts \
  > packages/core/tests/unit/flexPilot/fixtures/pilot-gate-texts.json
"""

import json
import random
import re
import subprocess
import sys
from pathlib import Path

PLATFORMS = {"macos": "darwin", "windows": "win32", "linux": "linux"}

SEED = 20261217
SHORT = 200
NORMALIZED_SAMPLE = 8
PLAIN_SAMPLE = 20
LONG_SAMPLE = 4
OUR_AGENT = "flexcrew"
OUR_PRODUCT = "Flex Pilot"


def package_name(root: Path) -> str:
    """The reference's package: the one directory under src/ with an __init__.py."""
    found = [d.name for d in (root / "src").iterdir() if (d / "__init__.py").is_file()]
    if len(found) != 1:
        raise SystemExit(f"expected one package under {root / 'src'}, found {found}")
    return found[0]


class Renamer:
    """The reference's agent name -> ours, in texts and in verdict reasons."""

    def __init__(self, reference: str):
        if len(reference) != len(OUR_AGENT):
            raise SystemExit(f"cannot rename {len(reference)} letters to {len(OUR_AGENT)} without moving positions")
        sep = "(?:''|\"\")?"
        self.pattern = re.compile(sep.join(re.escape(c) for c in reference), re.I)
        self.product = reference.capitalize()

    def count(self, text: str) -> int:
        return len(self.pattern.findall(text))

    def text(self, text: str) -> str:
        def fix(m: re.Match) -> str:
            out, i = [], 0
            for ch in m.group(0):
                if ch.isalpha():
                    ours = OUR_AGENT[i]
                    out.append(ours.upper() if ch.isupper() else ours)
                    i += 1
                else:
                    out.append(ch)
            return "".join(out)

        return self.pattern.sub(fix, text)

    def reasons(self, value):
        """Verdicts as JSON values, with the product name in reasons replaced."""
        return json.loads(json.dumps(value).replace(self.product, OUR_PRODUCT))


def rule_rows(data: dict, _root: Path, names: Renamer) -> dict:
    rows, dropped = [], 0
    for c in data["cases"]:
        command = dict(c["c"])
        if isinstance(command.get("text"), str):
            command["text"] = names.text(command["text"])
        verdicts = names.reasons([c["v"], c["r"], c["o"], c.get("x")])
        if OUR_PRODUCT in json.dumps(verdicts) and OUR_AGENT not in json.dumps(command).lower():
            dropped += 1  # the agent is spelled in a way the renaming does not reach
            continue
        rows.append([PLATFORMS[c["p"]], command, c.get("g", []), c.get("h", []), *verdicts])
    return {"rows": rows, "renamed_out": dropped}


def renamed_rows(rows: list, names: Renamer) -> list:
    """Rows [text, flags, normalized?] with our agent name; rows an escape spells the name in are left out."""
    out = []
    for row in rows:
        text, rest = row[0], list(row[1:])
        normalized = rest[1] if len(rest) > 1 else text
        if names.count(text) != names.count(normalized):
            continue
        renamed = [names.text(text), rest[0]]
        if len(rest) > 1:
            renamed.append(names.text(rest[1]))
        out.append(renamed)
    return out


def text_rows(data: dict, root: Path, names: Renamer) -> dict:
    backtracking = json.loads((root / "clients/brain/gate/tests/fixtures/backtracking.json").read_text(encoding="utf-8"))
    rng = random.Random(SEED)
    kept, long = [], []
    for row in data["texts"]:
        text, flags = row[0], row[1]
        if len(text) > SHORT:
            long.append(row)
        elif flags:
            kept.append(row)
        elif rng.randrange(NORMALIZED_SAMPLE if len(row) > 2 else PLAIN_SAMPLE) == 0:
            kept.append(row)
    kept += rng.sample(long, min(LONG_SAMPLE, len(long)))
    return {
        "python": data.get("python"),
        "unidata": data.get("unidata"),
        "selection": (
            f"texts: every text of at most {SHORT} code points with a flag set, a seeded sample "
            f"(seed {SEED}) of the others: 1 in {NORMALIZED_SAMPLE} with a normalized form, "
            f"1 in {PLAIN_SAMPLE} without, and {LONG_SAMPLE} longer texts; probes and fuzz in full"
        ),
        "source_texts": len(data["texts"]),
        "texts": renamed_rows(kept, names),
        "probes": renamed_rows(data["probes"], names),
        "fuzz": renamed_rows(data["fuzz"]["cases"], names),
        # How the reference's Python reads characters: \w and \s as code point
        # ranges, and what IGNORECASE folds onto each letter.
        "classes": {"word": data["classes"]["word"], "space": data["classes"]["space"]},
        "fold": data["fold"],
        "backtracking": {k: backtracking[k] for k in ("prefixes", "units", "cap")},
    }


PARTS = {"rules": rule_rows, "texts": text_rows}


def main() -> None:
    root = Path(sys.argv[1]).resolve()
    part = sys.argv[2] if len(sys.argv) > 2 else "rules"
    if part not in PARTS:
        raise SystemExit(f"unknown part {part!r}")
    data = json.loads((root / "clients/brain/gate/tests/fixtures/gate_cases.json").read_text(encoding="utf-8"))
    commit = subprocess.run(["git", "-C", str(root), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    header = {
        "source": "the Flex Pilot reference checkout (MIT): clients/brain/gate/tests/fixtures/gate_cases.json",
        "commit": commit,
        "generated_by": data.get("generated_by"),
    }
    # The texts hold invisible characters (U+2028, U+0085, U+FEFF ...) that editors
    # and formatters rewrite; escaping every non-ASCII character keeps them intact.
    json.dump({**header, **PARTS[part](data, root, Renamer(package_name(root)))}, sys.stdout, ensure_ascii=part == "texts", separators=(",", ":"))
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
