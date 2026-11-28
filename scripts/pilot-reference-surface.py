#!/usr/bin/env python3
"""Extract the external contract of the Flex Pilot reference checkout into JSON.

Reads source files with `ast` and `json` only; nothing from the checkout is
imported or executed. The output pins the parity target used by
docs/flex-pilot-plan.md and docs/flex-pilot-parity.md.

The reference's own package name is read from the checkout (the one package
under src/) and written as `{app}` in the output, so tool names read
`{app}_act` and the data folder `.{app}`.

Usage: python3 -I scripts/pilot-reference-surface.py <reference-checkout> > docs/flex-pilot-reference-surface.json
"""

from __future__ import annotations

import ast
import json
import subprocess
import sys
from pathlib import Path


def module_dict(path: Path, name: str) -> dict[str, str]:
    """Return a module-level `NAME: dict[str, str] = {...}` literal."""
    tree = ast.parse(path.read_text())
    for node in tree.body:
        target = getattr(node, "target", None) or (node.targets[0] if isinstance(node, ast.Assign) else None)
        if isinstance(target, ast.Name) and target.id == name:
            return ast.literal_eval(node.value)
    raise SystemExit(f"{name} not found in {path}")


PLACEHOLDER = "{app}"


def package_name(root: Path) -> str:
    """The reference's package: the one directory under src/ with an __init__.py."""
    found = [d.name for d in (root / "src").iterdir() if (d / "__init__.py").is_file()]
    if len(found) != 1:
        raise SystemExit(f"expected one package under {root / 'src'}, found {found}")
    return found[0]


def mcp_tools(path: Path, package: str) -> list[str]:
    tree = ast.parse(path.read_text())
    return sorted(
        n.name for n in ast.walk(tree)
        if isinstance(n, ast.AsyncFunctionDef | ast.FunctionDef) and n.name.startswith(f"{package}_")
    )


def config_fields(path: Path) -> list[dict[str, str]]:
    tree = ast.parse(path.read_text())
    for node in tree.body:
        if isinstance(node, ast.ClassDef) and node.name == "Config":
            fields = []
            for item in node.body:
                if isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name):
                    fields.append({
                        "name": item.target.id,
                        "type": ast.unparse(item.annotation),
                        "default": ast.unparse(item.value) if item.value is not None else None,
                    })
            return fields
    raise SystemExit("Config class not found")


def cli_declarations(*paths: Path) -> dict[str, object]:
    """Map each parser to its literal add_argument declarations.

    Keys are subcommand names; a key that is not a subcommand is the source
    variable of a shared parser (for example common options). Options added
    through helper loops or computed names are not expanded here; the parity
    checklist requires a separate audit of those dynamic options.
    """
    tree = ast.Module(body=[n for p in paths for n in ast.parse(p.read_text()).body], type_ignores=[])
    parsers: dict[str, str] = {}
    out: dict[str, list[dict[str, object]]] = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Call):
            call = node.value
            if isinstance(call.func, ast.Attribute) and call.func.attr == "add_parser" and call.args:
                name = call.args[0]
                if isinstance(name, ast.Constant) and isinstance(node.targets[0], ast.Name):
                    parsers[node.targets[0].id] = name.value
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "add_argument":
            owner = node.func.value
            owner_name = owner.id if isinstance(owner, ast.Name) else ast.unparse(owner)
            flags = [a.value for a in node.args if isinstance(a, ast.Constant)]
            if not flags:
                continue
            decl: dict[str, object] = {"flags": flags}
            for kw in node.keywords:
                if kw.arg in ("default", "choices", "action", "type", "nargs"):
                    decl[kw.arg] = ast.unparse(kw.value)
            out.setdefault(parsers.get(owner_name, owner_name), []).append(decl)
    return {"subcommands": sorted(set(parsers.values())), "arguments": out}


def main() -> None:
    root = Path(sys.argv[1]).resolve()
    package = package_name(root)
    src = root / "src" / package
    protocol = json.loads((root / "protocol" / f"{package}-protocol.v1.json").read_text())
    events = protocol["$defs"]["Envelope"]["properties"]["type"]["enum"]
    commit = subprocess.run(["git", "-C", str(root), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    dirty = subprocess.run(["git", "-C", str(root), "status", "--porcelain"], capture_output=True, text=True, check=True).stdout.strip()
    providers = module_dict(src / "providers" / "__init__.py", "VENDORS")
    deciders = module_dict(src / "decide" / "__init__.py", "DECIDERS")
    surface = {
        "reference": {"commit": commit, "clean": not dirty},
        "provider_aliases": providers,
        "provider_backends": sorted(set(providers.values())),
        "decision_aliases": deciders,
        "decision_backends": sorted(set(deciders.values())),
        "live_backends": sorted(p.stem for p in (src / "live").glob("*.py") if p.stem in {"gemini", "openai", "qwen", "fake"}),
        "mcp_tools": mcp_tools(src / "mcp" / "__init__.py", package),
        "cli": cli_declarations(src / "cli.py", src / "update.py"),
        "config_fields": config_fields(src / "config.py"),
        "protocol": {
            "version": protocol.get("x-version"),
            "endpoint": protocol.get("x-endpoint"),
            "events": events,
            "event_count": len(events),
            "modes": list(protocol["x-modes"]),
            "default_mode": protocol.get("x-default-mode"),
            "capabilities": list(protocol["x-capabilities"]),
            "media": protocol["x-media"],
            "client_errors": protocol.get("x-client-errors"),
            "draw": protocol.get("x-draw"),
        },
    }
    surface["counts"] = {
        "provider_aliases": len(providers),
        "decision_aliases": len(deciders),
        "mcp_tools": len(surface["mcp_tools"]),
        "protocol_events": len(events),
        "config_fields": len(surface["config_fields"]),
        "cli_subcommands": len(surface["cli"]["subcommands"]),
    }
    text = json.dumps(surface, indent=2, sort_keys=False)
    sys.stdout.write(text.replace(package, PLACEHOLDER) + "\n")


if __name__ == "__main__":
    main()
