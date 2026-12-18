"""The context challenge: identical task, different amounts of evidence.

Structural coverage is always available. Model-quality rows are recorded only
after real API runs, never filled in by hand.
"""

from __future__ import annotations

from .analyze import FINDING_SCHEMA, analysis_task, build_sections
from .config import RULES
from .pack import count_tokens, pack_request
from .savant import complete_json, complete_json_usage

STRATEGIES = [
    ("32K + retrieval", 32_000, "rag"),
    ("128K + retrieval", 128_000, "rag"),
    ("map-reduce", None, "map"),
    ("Savant 4M, single request", 4_000_000, "full"),
]

PRIORITY = [
    "rule implementation",
    "existing tests and fixtures",
    "suppressed code examples",
    "comparable unsuppressed examples",
    "historical issues and discussions",
    "configuration and documentation",
]

TASK = """Rule under investigation: {rule} ({label}).
Known cluster ids: {ids}.

Using only the evidence above, produce findings for the strongest clusters.
For each finding give the cluster_id, a verdict, confidence, a rationale that
cites concrete files or repositories, the narrowest exemption you would accept,
and the counterexample conditions that would make that exemption unsafe.
Do not invent cluster ids. If the evidence is insufficient, say so in the
rationale and use verdict "unclassified"."""


def rag_sections(sections: dict[str, str], budget: int) -> dict[str, str]:
    """A conventional retrieval baseline: priority order, truncate at the window."""
    out: dict[str, str] = {}
    remaining = budget
    for key in PRIORITY:
        text = sections.get(key, "")
        if not text:
            continue
        tokens = count_tokens(text)
        if tokens <= remaining:
            out[key] = text
            remaining -= tokens
        else:
            approx_chars = int(len(text) * remaining / max(tokens, 1))
            out[key] = text[:approx_chars]
            remaining = 0
            break
    return out


def _chunks(text: str, max_tokens: int) -> list[str]:
    if count_tokens(text) <= max_tokens:
        return [text]
    parts = []
    size = max_tokens * 3
    for start in range(0, len(text), size):
        parts.append(text[start:start + size])
    return parts


def _map_reduce(sections: dict[str, str], rule: str) -> dict[str, str]:
    import os
    from concurrent.futures import ThreadPoolExecutor

    jobs: list[tuple[str, int, str]] = []
    for key, text in sections.items():
        for i, chunk in enumerate(_chunks(text, 20_000)):
            jobs.append((key, i, chunk))

    def summarize(job: tuple[str, int, str]) -> str:
        key, i, chunk = job
        payload = complete_json(
            "You compress evidence for a linter-maintainer investigation. "
            "Keep concrete file paths, repository names, code shapes and counts. "
            'Return JSON: {"notes": "..."}',
            f"Evidence kind: {key} (part {i + 1})\n\n{chunk}",
            {"type": "object", "properties": {"notes": {"type": "string"}}, "required": ["notes"]},
            name="chunk_notes",
        )
        return f"[{key}] {payload.get('notes', '')}"

    workers = int(os.environ.get("NOQA_BENCH_WORKERS", "6"))
    with ThreadPoolExecutor(max_workers=workers) as pool:
        summaries = list(pool.map(summarize, jobs))
    return {"map-reduce summaries": "\n\n".join(summaries)}


def run_benchmark(rule: str, suppressions: list[dict], active: list[dict],
                  clusters: list[dict], strategies: list[str] | None = None) -> dict:
    sections = build_sections(rule, suppressions, active)
    ids = ", ".join(c["id"] for c in clusters[:12])
    results = []
    for name, window, mode in STRATEGIES:
        if strategies and name not in strategies:
            continue
        if mode == "rag":
            selected = rag_sections(sections, (window or 32_000) - 1_200)
            request = pack_request(rule, RULES[rule], selected)
        elif mode == "map":
            request = pack_request(rule, RULES[rule], _map_reduce(sections, rule))
        else:
            request = pack_request(rule, RULES[rule], sections)
        task = TASK.format(rule=rule, label=RULES[rule], ids=ids)
        payload, usage = complete_json_usage(request["system"], request["user"] + "\n\n" + task,
                                            FINDING_SCHEMA)
        valid = {c["id"] for c in clusters}
        findings = [f for f in payload.get("findings", []) if f.get("cluster_id") in valid]
        results.append({
            "strategy": name,
            "evidence_tokens": sum(request["ledger"].values()),
            "request_tokens": count_tokens(request["system"]) + count_tokens(request["user"]),
            "prompt_tokens": usage["prompt_tokens"],
            "completion_tokens": usage["completion_tokens"],
            "findings": len(findings),
            "grounded_findings": len({f["cluster_id"] for f in findings}),
            "cluster_ids": sorted({f["cluster_id"] for f in findings}),
            "verdicts": sorted({f.get("verdict", "unclassified") for f in findings}),
        })
    return {"status": "complete", "rule": rule, "results": results}


OVERLAP_STRATEGIES = ("32K + retrieval", "128K + retrieval", "closed book (no evidence)")


def run_overlap(rule: str, suppressions: list[dict], active: list[dict],
                clusters: list[dict], full_ids: list[str],
                strategies: list[str] | None = None) -> dict:
    """Re-run retrieval baselines with the main analysis task, then compare ids.

    This answers one question only: how much of the full-context finding set a
    truncated context recovers. It does not re-run the full request; the
    reference is the existing full-context analysis.
    """
    sections = build_sections(rule, suppressions, active)
    task = analysis_task(rule, clusters)
    valid = {c["id"] for c in clusters}
    results = []
    for name, window, mode in STRATEGIES + [("closed book (no evidence)", 0, "closed")]:
        if name not in OVERLAP_STRATEGIES:
            continue
        if strategies and name not in strategies:
            continue
        selected = rag_sections(sections, (window or 32_000) - 1_200) if window else {}
        request = pack_request(rule, RULES[rule], selected)
        payload, usage = complete_json_usage(
            request["system"], request["user"] + task, FINDING_SCHEMA)
        findings = [f for f in payload.get("findings", []) if f.get("cluster_id") in valid]
        ids = sorted({f["cluster_id"] for f in findings})
        matched = sorted(set(ids) & set(full_ids))
        results.append({
            "strategy": name,
            "prompt_tokens": usage["prompt_tokens"],
            "findings": len(findings),
            "cluster_ids": ids,
            "matched_ids": matched,
            "overlap_pct": round(len(matched) / max(len(full_ids), 1) * 100, 1),
            "unique_ids": sorted(set(ids) - set(full_ids)),
        })
    return {
        "rule": rule,
        "task": "main analysis task",
        "reference_findings": len(full_ids),
        "results": results,
    }
