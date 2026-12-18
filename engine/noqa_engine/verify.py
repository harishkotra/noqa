"""Prove each suppression. Nothing in the report is taken on faith.

Ruff is run twice per repository:

* with ``--ignore-noqa``: every diagnostic that *would* fire, including the
  silenced ones. A suppression that matches one of these is verified.
* normally: the diagnostics developers still see. These become counterevidence.

A suppression whose code no longer fires is obsolete: the comment outlived the
warning it was written for.
"""

from __future__ import annotations

import ast
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

from .config import RULES
from .extract import (
    _before,
    _classify,
    _enclosing,
    _shape,
    _statement_for_line,
    parent_map,
)
from .models import Repo, Suppression

RULES_ARG = ",".join(RULES)


def ruff_bin() -> str:
    """Prefer the Ruff installed next to this interpreter over whatever is on PATH."""
    if os.environ.get("RUFF_BIN"):
        return os.environ["RUFF_BIN"]
    sibling = Path(sys.executable).with_name("ruff")
    if sibling.exists():
        return str(sibling)
    return shutil.which("ruff") or "ruff"


def _ruff_json(repo_path: Path, ignore_noqa: bool) -> tuple[list[dict], str | None]:
    cmd = [ruff_bin(), "check", "--no-cache", "--select", RULES_ARG, "--output-format", "json"]
    if ignore_noqa:
        cmd.append("--ignore-noqa")
    cmd.append(".")
    try:
        proc = subprocess.run(cmd, cwd=repo_path, capture_output=True, text=True,
                              timeout=600, check=False)
    except subprocess.TimeoutExpired:
        return [], "ruff timed out"
    except OSError as exc:
        return [], f"ruff could not start: {exc}"
    if proc.returncode not in (0, 1):
        detail = (proc.stderr or proc.stdout or "unknown error").strip().splitlines()
        return [], detail[-1] if detail else "ruff failed"
    try:
        payload = json.loads(proc.stdout or "[]")
        return (payload if isinstance(payload, list) else []), None
    except json.JSONDecodeError:
        return [], "ruff produced invalid JSON"


def _key(repo_path: Path, filename: str, row: int) -> tuple[str, int]:
    path = Path(filename)
    if path.is_absolute():
        try:
            path = path.relative_to(repo_path)
        except ValueError:
            path = Path(path.name)
    return str(path), row


def collect_diagnostics(repo: Repo) -> tuple[dict, dict, str | None]:
    root = Path(repo.path)
    suppressed: dict[tuple[str, int], list[str]] = {}
    active: dict[tuple[str, int], list[str]] = {}
    payload, error = _ruff_json(root, ignore_noqa=True)
    if error:
        return suppressed, active, error
    for diag in payload:
        k = _key(root, diag.get("filename", ""), diag.get("location", {}).get("row", 0))
        suppressed.setdefault(k, []).append(diag.get("code") or "")
    payload, error = _ruff_json(root, ignore_noqa=False)
    if error:
        return suppressed, active, error
    for diag in payload:
        k = _key(root, diag.get("filename", ""), diag.get("location", {}).get("row", 0))
        active.setdefault(k, []).append(diag.get("code") or "")
    return suppressed, active, None


def apply_verification(repo: Repo, suppressions: list[Suppression],
                       suppressed: dict, active: dict, available: bool = True) -> None:
    for s in suppressions:
        if not available:
            s.verified = False
            s.obsolete = False
            continue
        hits = suppressed.get((s.path, s.line), [])
        tracked = [c for c in s.codes if c in RULES]
        if tracked:
            matched = [c for c in hits if c in tracked]
            s.verified = bool(matched)
            s.obsolete = not matched
        elif s.codes:
            # A suppression for a rule we did not run. Neither verified nor obsolete.
            s.verified = False
            s.obsolete = False
        else:
            s.codes = sorted(set(hits))
            s.verified = bool(hits)
            s.obsolete = False


def active_contexts(repo: Repo, active: dict) -> list[dict]:
    """Give unsuppressed diagnostics the same structural treatment."""
    root = Path(repo.path)
    cache: dict[str, tuple[str, ast.Module | None, dict]] = {}
    out: list[dict] = []
    for (rel, line), codes in active.items():
        if rel not in cache:
            try:
                src = (root / rel).read_text(encoding="utf-8", errors="replace")
                tree = ast.parse(src)
                cache[rel] = (src, tree, parent_map(tree))
            except (OSError, SyntaxError):
                cache[rel] = ("", None, {})
        src, tree, parents = cache[rel]
        if tree is None:
            continue
        statement, chain = _statement_for_line(tree, line, parents)
        if statement is None:
            continue
        before = _before(statement, chain, src)
        category = _classify(statement, before, chain, src)
        lines = src.splitlines()
        snippet = "\n".join(lines[max(0, line - 4):line + 3])
        out.append({
            "repo": repo.name,
            "path": rel,
            "line": line,
            "codes": codes,
            "category": category,
            "shape": _shape(statement),
            "enclosing": _enclosing(chain),
            "statement": " ".join((ast.get_source_segment(src, statement) or "").split())[:300],
            "snippet": snippet[:1200],
            "url": f"https://github.com/{repo.name}/blob/{repo.commit}/{rel}#L{line}",
        })
    return out
