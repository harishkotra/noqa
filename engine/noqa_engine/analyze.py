"""Build the one-shot Savant request and validate what comes back."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from .collect import repo_dir
from .config import OUT_DIR, RULES
from .pack import count_tokens, find_rule_evidence, pack_request, read_files
from .savant import complete_json, model

FINDING_SCHEMA = {
    "type": "object",
    "properties": {
        "findings": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "cluster_id": {"type": "string"},
                    "verdict": {
                        "type": "string",
                        "enum": [
                            "candidate-exemption", "legitimate-preference",
                            "counterexample-risk", "obsolete-suppression",
                            "possible-tool-defect", "unclassified",
                        ],
                    },
                    "confidence": {"type": "number"},
                    "rationale": {"type": "string"},
                    "narrowest_exemption": {"type": "string"},
                    "counterexample_conditions": {"type": "array", "items": {"type": "string"}},
                    "regression_test": {"type": "string"},
                },
                "required": ["cluster_id", "verdict", "confidence", "rationale"],
            },
        }
    },
    "required": ["findings"],
}


def github_history(ruff_repo: Path, code: str, limit: int = 20) -> str:
    """Fetch real rule discussions through the authenticated GitHub CLI."""
    try:
        proc = subprocess.run(
            ["gh", "api", "-X", "GET", "search/issues",
             "-f", f"q={code} repo:astral-sh/ruff", "-f", f"per_page={limit}",
             "--jq", ".items[] | \"#\\(.number) [\\(.state)] \\(.title)\\n\\(.body // \"\" | .[0:600])\""],
            capture_output=True, text=True, timeout=60, check=False,
        )
        return proc.stdout.strip() if proc.returncode == 0 else ""
    except (OSError, subprocess.TimeoutExpired):
        return ""


def _module(repo: str, path: str, cache: dict[str, str], limit: int = 48_000) -> str:
    key = f"{repo}/{path}"
    if key in cache:
        return cache[key]
    file = repo_dir(repo) / path
    try:
        text = file.read_text(encoding="utf-8", errors="replace")[:limit]
    except OSError:
        text = ""
    cache[key] = text
    return text


def suppression_examples(suppressions: list[dict], full_modules: bool = True,
                         token_budget: int = 3_200_000) -> str:
    """Every in-scope suppression, with each unique module included once.

    There is no retrieval step to hide behind: the budget is spent in order of
    category size, and the ledger reports exactly what fit.
    """
    by_cat: dict[str, list[dict]] = {}
    for s in suppressions:
        by_cat.setdefault(s["category"], []).append(s)
    ordered = sorted(by_cat.items(), key=lambda kv: len(kv[1]), reverse=True)
    chunks: list[str] = []
    modules: dict[str, str] = {}
    seen_modules: set[str] = set()
    spent = 0
    for cat, items in ordered:
        entries: list[str] = []
        for i in items:
            if spent >= token_budget:
                break
            entry = (
                f"--- {i['repo']}/{i['path']}:{i['line']} [{','.join(i['codes'])}]\n"
                f"enclosing: {i['enclosing']}\n```python\n{i['context']}\n```"
            )
            spent += count_tokens(entry)
            key = f"{i['repo']}/{i['path']}"
            if full_modules and key not in seen_modules:
                module = _module(i["repo"], i["path"], modules)
                module_tokens = count_tokens(module) if module else 0
                if module and spent + module_tokens <= token_budget:
                    seen_modules.add(key)
                    entry += f"\nfull module (truncated):\n```python\n{module}\n```"
                    spent += module_tokens
            entries.append(entry)
        if entries:
            chunks.append(
                f"### Category: {cat} ({len(items)} suppressions across "
                f"{len({i['repo'] for i in items})} repositories)\n" + "\n\n".join(entries)
            )
    return "\n\n".join(chunks)


def counterexample_text(active: list[dict], rule: str, limit: int = 40) -> str:
    items = [a for a in active if rule in a["codes"]]
    seen = set()
    chosen = []
    for item in items:
        key = (item["category"], item["repo"])
        if key in seen:
            continue
        seen.add(key)
        chosen.append(item)
        if len(chosen) >= limit:
            break
    return "\n\n".join(
        f"--- {i['repo']}/{i['path']}:{i['line']} (NOT suppressed, category: {i['category']})\n"
        f"```python\n{i['snippet']}\n```"
        for i in chosen
    )


def build_sections(rule: str, suppressions: list[dict], active: list[dict],
                   include_history: bool = True) -> dict[str, str]:
    ruff = repo_dir("astral-sh/ruff")
    found = find_rule_evidence(ruff, rule) if ruff.exists() else {"implementation": [], "tests": []}
    implementation = read_files(ruff, found["implementation"]) if found["implementation"] else ""
    tests = read_files(ruff, found["tests"]) if found["tests"] else ""
    docs = ""
    for candidate in (ruff / "docs" / "rules" / f"{rule}.md", ruff / f"docs/rules/{rule}.md"):
        if candidate.exists():
            docs = candidate.read_text(encoding="utf-8", errors="replace")
            break
    history = github_history(ruff, rule) if include_history else ""
    return {
        "rule implementation": implementation,
        "existing tests and fixtures": tests,
        "suppressed code examples": suppression_examples(suppressions, full_modules=True),
        "comparable unsuppressed examples": counterexample_text(active, rule),
        "historical issues and discussions": history,
        "configuration and documentation": docs,
    }


def analysis_task(rule: str, clusters: list[dict]) -> str:
    cluster_list = "\n".join(
        f"- {c['id']}: {c['label']} ({c['count']} suppressions, {c['repos']} repositories, "
        f"heuristic verdict: {c['verdict']})"
        for c in clusters
    )
    return (
        "\n\n## YOUR TASK\n"
        "Analyse only these clusters, and use their ids verbatim as cluster_id:\n"
        f"{cluster_list}\n\n"
        "For each cluster decide whether the suppressions reveal a missing exception, "
        "a legitimate preference, an obsolete suppression, a possible tool defect, or "
        "something unclassified. Propose the narrowest exemption and the counterexample "
        "conditions that would make it unsafe. Return JSON only."
    )


def run_analysis(rule: str, suppressions: list[dict], active: list[dict],
                 clusters: list[dict], mock: bool = False) -> dict:
    sections = build_sections(rule, suppressions, active)
    request = pack_request(rule, RULES.get(rule, rule), sections)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / f"request-{rule}.json").write_text(json.dumps(request, indent=2))
    if mock:
        findings = []
        for c in clusters[:8]:
            findings.append({
                "cluster_id": c["id"],
                "verdict": "candidate-exemption" if c["count"] >= 10 else "legitimate-preference",
                "confidence": 0.5,
                "rationale": "Mock finding for UI development. Not produced by Savant.",
                "narrowest_exemption": "",
                "counterexample_conditions": [],
                "regression_test": "",
            })
        return {"status": "mock", "model": "mock", "findings": findings,
                "ledger": request["ledger"], "total_tokens": request["total_tokens"]}
    payload = complete_json(request["system"], request["user"] + analysis_task(rule, clusters),
                            FINDING_SCHEMA)
    valid_ids = {c["id"] for c in clusters}
    raw_findings = payload.get("findings", [])
    findings = [f for f in raw_findings if f.get("cluster_id") in valid_ids]
    discarded = len(raw_findings) - len(findings)
    if discarded:
        print(
            f"  {rule}: discarded {discarded} finding(s) with unknown cluster ids: "
            f"{sorted({str(f.get('cluster_id')) for f in raw_findings if f.get('cluster_id') not in valid_ids})}",
            file=sys.stderr,
        )
    (OUT_DIR / f"savant-{rule}.json").write_text(json.dumps(payload, indent=2))
    return {"status": "complete", "model": model(), "findings": findings,
            "ledger": request["ledger"], "total_tokens": request["total_tokens"]}
