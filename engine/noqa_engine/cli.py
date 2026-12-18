"""noqascan: collect, verify, pack and (optionally) ask Savant."""

from __future__ import annotations

import argparse
import json
import sys

from . import __version__
from .analyze import build_sections, run_analysis
from .collect import discover
from .config import OUT_DIR, RULES, WEB_DATA, ensure_dirs
from .extract import document_repo
from .pack import pack_request
from .report import build_report
from .verify import active_contexts, apply_verification, collect_diagnostics

STATE = OUT_DIR / "state.json"


def _log(message: str) -> None:
    print(message, file=sys.stderr, flush=True)


def _save_state(state: dict) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    STATE.write_text(json.dumps(state, indent=1))


def _load_state() -> dict:
    if not STATE.exists():
        raise SystemExit("no state found. Run `noqascan run` first.")
    return json.loads(STATE.read_text())


def _prepare_requests(suppressions: list[dict], active: list[dict]) -> dict[str, dict]:
    requests: dict[str, dict] = {}
    for code in RULES:
        rule_supp = [s for s in suppressions if code in s["codes"]]
        sections = build_sections(code, rule_supp, active)
        requests[code] = pack_request(code, RULES[code], sections)
        (OUT_DIR / f"request-{code}.json").write_text(json.dumps(requests[code], indent=2))
    return requests


def _write_report(state: dict) -> dict:
    report = build_report(
        repos=state["repos"],
        suppressions=state["suppressions"],
        active=state["active"],
        other_counts=state["other_counts"],
        savant=state.get("savant", {}),
        requests=state.get("requests", {}),
        out_of_scope=state.get("out_of_scope", 0),
        generated_tests={},
        benchmark_results=state.get("benchmark"),
        overlap_results=state.get("overlap"),
        ruff_failures=state.get("ruff_failures"),
    )
    WEB_DATA.parent.mkdir(parents=True, exist_ok=True)
    WEB_DATA.write_text(json.dumps(report, indent=1))
    return report


def cmd_run(args: argparse.Namespace) -> None:
    ensure_dirs()
    repos = discover()
    if not repos:
        raise SystemExit(f"no repositories found in {OUT_DIR.parent / 'data' / 'repos'}")
    all_supp = []
    active = []
    failures: dict[str, str] = {}
    other_counts: dict[str, int] = {}
    for repo in repos:
        _log(f"  scanning {repo.name} ({repo.python_files} python files)")
        suppressions, counts = document_repo(repo)
        for key, value in counts.items():
            other_counts[key] = other_counts.get(key, 0) + value
        suppressed, act, error = collect_diagnostics(repo)
        if error:
            failures[repo.name] = error
            _log(f"  ruff failed in {repo.name}: {error} (suppressions left unverified)")
        apply_verification(repo, suppressions, suppressed, act, available=not error)
        if not error:
            active.extend(active_contexts(repo, act))
        all_supp.extend(suppressions)

    in_scope = [s for s in all_supp
                if s.verified or s.obsolete or (set(s.codes) & set(RULES)) or not s.codes]
    out_of_scope = len(all_supp) - len(in_scope)
    _log(f"  {len(all_supp)} noqa comments, {len(in_scope)} in scope for {', '.join(RULES)}")

    supp_dicts = [s.to_dict() for s in in_scope]
    requests = _prepare_requests(supp_dicts, active)
    state = {
        "version": __version__,
        "repos": [r.to_dict() for r in repos],
        "suppressions": supp_dicts,
        "active": active,
        "other_counts": other_counts,
        "out_of_scope": out_of_scope,
        "ruff_failures": failures,
        "requests": requests,
        "savant": {},
    }
    if args.savant or args.mock_savant:
        state["savant"] = _run_savant(state, mock=args.mock_savant)
    _save_state(state)
    report = _write_report(state)
    totals = report["totals"]
    _log(f"  verified {totals['verified']}, obsolete {totals['obsolete']}, "
         f"{totals['evidence_tokens']} evidence tokens")
    _log(f"  report → {WEB_DATA}")


def _run_savant(state: dict, mock: bool = False) -> dict[str, dict]:
    results: dict[str, dict] = {}
    for code in RULES:
        rule_supp = [s for s in state["suppressions"] if code in s["codes"]]
        _log(f"  asking Savant about {code} "
             f"({len(rule_supp)} suppressions, {'mock' if mock else 'live'})")
        clusters = _clusters_for(code, rule_supp, state["active"])
        try:
            results[code] = run_analysis(code, rule_supp, state["active"], clusters, mock=mock)
        except Exception as exc:
            _log(f"  {code}: {exc}")
            results[code] = {"status": "error", "model": None, "findings": [],
                             "error": str(exc)}
    return results


def _clusters_for(code: str, suppressions: list[dict], active: list[dict]) -> list[dict]:
    from .report import build_clusters

    clusters, _ = build_clusters(code, suppressions, active)
    return clusters


def cmd_analyze(args: argparse.Namespace) -> None:
    state = _load_state()
    state.setdefault("savant", {})
    codes = [args.rule] if args.rule else list(RULES)
    for code in codes:
        rule_supp = [s for s in state["suppressions"] if code in s["codes"]]
        clusters = _clusters_for(code, rule_supp, state["active"])
        _log(f"  asking Savant about {code} ({len(rule_supp)} suppressions)")
        state["savant"][code] = run_analysis(
            code, rule_supp, state["active"], clusters, mock=args.mock)
    _save_state(state)
    report = _write_report(state)
    _log(f"  findings: {sum(r['savant']['findings'] for r in report['rules'])}")


def cmd_verify(args: argparse.Namespace) -> None:
    """Re-run Ruff over the saved corpus without re-extracting every file."""
    from .models import Repo, Suppression

    state = _load_state()
    repos = [Repo(**r) for r in state["repos"]]
    suppressions = [Suppression(**s) for s in state["suppressions"]]
    for s in suppressions:
        s.verified = False
        s.obsolete = False
    active: list[dict] = []
    failures: dict[str, str] = {}
    for repo in repos:
        _log(f"  verifying {repo.name}")
        suppressed, act, error = collect_diagnostics(repo)
        if error:
            failures[repo.name] = error
            _log(f"  ruff failed in {repo.name}: {error}")
        apply_verification(repo, [s for s in suppressions if s.repo == repo.name],
                           suppressed, act, available=not error)
        if not error:
            active.extend(active_contexts(repo, act))
    state["suppressions"] = [s.to_dict() for s in suppressions]
    state["active"] = active
    state["ruff_failures"] = failures
    _log("  repacking after verification")
    state["requests"] = _prepare_requests(state["suppressions"], active)
    _save_state(state)
    _write_report(state)
    _log(f"  verified {sum(1 for s in suppressions if s.verified)}, "
         f"obsolete {sum(1 for s in suppressions if s.obsolete)}, "
         f"{len(failures)} repositories unavailable")


def cmd_reclassify(args: argparse.Namespace) -> None:
    import ast
    from collections import defaultdict

    from .collect import repo_dir
    from .extract import (
        _before_nodes,
        _block,
        _node_summary,
        _statement_for_line,
        classify_text,
        parent_map,
    )
    from .models import Repo

    state = _load_state()

    def normalize(name: str) -> str:
        return name if "/" in name else name.replace("_", "/", 1)

    for repo in state["repos"]:
        repo["name"] = normalize(repo["name"])
    for a in state["active"]:
        a["repo"] = normalize(a["repo"])

    cache: dict[str, tuple[str, ast.Module | None, dict]] = {}
    for s in state["suppressions"]:
        s["repo"] = normalize(s["repo"])
        path = repo_dir(s["repo"]) / s["path"]
        key = str(path)
        if key not in cache:
            try:
                source = path.read_text(encoding="utf-8", errors="replace")
                tree = ast.parse(source)
                cache[key] = (source, tree, parent_map(tree))
            except (OSError, SyntaxError):
                cache[key] = ("", None, {})
        source, tree, parents = cache[key]
        if tree is not None:
            statement, chain = _statement_for_line(tree, s["line"], parents)
            if statement is not None:
                nodes = _before_nodes(statement, chain, limit=8)
                s["before"] = [_node_summary(n, source) for n in nodes]
                s["block"] = _block(statement, nodes, source)
        s["category"] = classify_text(s["statement"], s["before"])
    repos = {r["name"]: Repo(**r) for r in state["repos"]}
    grouped: dict[str, dict] = defaultdict(dict)
    for a in state["active"]:
        grouped[a["repo"]][(a["path"], a["line"])] = a["codes"]
    active = []
    for name, diagnostics in grouped.items():
        if name in repos:
            active.extend(active_contexts(repos[name], diagnostics))
    state["active"] = active
    _log("  repacking after reclassification")
    state["requests"] = _prepare_requests(state["suppressions"], state["active"])
    _save_state(state)
    _write_report(state)
    _log("  reclassified")


def cmd_overlap(args: argparse.Namespace) -> None:
    from .benchmark import run_overlap

    state = _load_state()
    code = args.rule or "E402"
    savant = state.get("savant", {}).get(code, {})
    if savant.get("status") != "complete":
        raise SystemExit(f"{code} has no completed Savant analysis to compare against. Run `noqascan analyze --rule {code}` first.")
    full_ids = sorted({f["cluster_id"] for f in savant.get("findings", [])})
    rule_supp = [s for s in state["suppressions"] if code in s["codes"]]
    clusters = _clusters_for(code, rule_supp, state["active"])
    _log(f"  re-running retrieval baselines for {code} against {len(full_ids)} full-context findings")
    fresh = run_overlap(code, rule_supp, state["active"], clusters, full_ids,
                        strategies=args.strategy or None)
    existing = state.get("overlap") or {}
    rows = {row["strategy"]: row for row in existing.get("results", [])}
    for row in fresh["results"]:
        rows[row["strategy"]] = row
    fresh["results"] = list(rows.values())
    state["overlap"] = fresh
    _save_state(state)
    _write_report(state)
    for row in fresh["results"]:
        _log(f"  {row['strategy']}: {len(row['matched_ids'])}/{len(full_ids)} matched "
             f"({row['overlap_pct']}%), {len(row['unique_ids'])} unique")


def cmd_pack(args: argparse.Namespace) -> None:
    state = _load_state()
    _log("  packing evidence into one request per rule")
    state["requests"] = _prepare_requests(state["suppressions"], state["active"])
    _save_state(state)
    _write_report(state)
    for code, request in state["requests"].items():
        _log(f"  {code}: {request['total_tokens']} tokens")


def cmd_bench(args: argparse.Namespace) -> None:
    from .benchmark import run_benchmark

    state = _load_state()
    code = args.rule or "E402"
    rule_supp = [s for s in state["suppressions"] if code in s["codes"]]
    clusters = _clusters_for(code, rule_supp, state["active"])
    _log(f"  benchmarking {code} across strategies ({len(clusters)} clusters)")
    state["benchmark"] = run_benchmark(code, rule_supp, state["active"], clusters,
                                      strategies=args.strategy or None)
    _save_state(state)
    _write_report(state)
    _log("  benchmark complete")


def cmd_report(args: argparse.Namespace) -> None:
    state = _load_state()
    report = _write_report(state)
    _log(f"report → {WEB_DATA} ({report['totals']['suppressions']} suppressions)")


def cmd_status(args: argparse.Namespace) -> None:
    state = _load_state()
    print(f"repos:       {len(state['repos'])}")
    print(f"suppressions:{len(state['suppressions'])}")
    print(f"active:      {len(state['active'])}")
    for code, result in state.get("savant", {}).items():
        print(f"savant {code}: {result.get('status')} ({len(result.get('findings', []))} findings)")
    for code, req in state.get("requests", {}).items():
        print(f"request {code}: {req.get('total_tokens', 0)} tokens")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="noqascan", description=__doc__)
    parser.add_argument("--version", action="version", version=__version__)
    sub = parser.add_subparsers(dest="command", required=True)

    run = sub.add_parser("run", help="collect evidence, verify and write the report")
    run.add_argument("--savant", action="store_true", help="call SubQ Savant (needs SUBQ_API_KEY)")
    run.add_argument("--mock-savant", action="store_true", help="generate placeholder findings for UI work")
    run.set_defaults(func=cmd_run)

    analyze = sub.add_parser("analyze", help="run Savant on an existing evidence set")
    analyze.add_argument("--rule", choices=list(RULES))
    analyze.add_argument("--mock", action="store_true")
    analyze.set_defaults(func=cmd_analyze)

    verify = sub.add_parser("verify", help="re-run Ruff verification and repack")
    verify.set_defaults(func=cmd_verify)

    reclassify = sub.add_parser("reclassify", help="refresh heuristic categories and repack")
    reclassify.set_defaults(func=cmd_reclassify)

    overlap = sub.add_parser("overlap", help="re-run retrieval baselines and compare finding ids with the full-context analysis")
    overlap.add_argument("--rule", choices=list(RULES), default="E402")
    overlap.add_argument("--strategy", action="append", help="limit to a named strategy (repeatable)")
    overlap.set_defaults(func=cmd_overlap)

    pack = sub.add_parser("pack", help="rebuild the Savant requests from the saved evidence set")
    pack.set_defaults(func=cmd_pack)

    bench = sub.add_parser("bench", help="run the context challenge (needs SUBQ_API_KEY)")
    bench.add_argument("--rule", choices=list(RULES), default="E402")
    bench.add_argument("--strategy", action="append", help="limit to a named strategy (repeatable)")
    bench.set_defaults(func=cmd_bench)

    report = sub.add_parser("report", help="rebuild the web report from the saved evidence set")
    report.set_defaults(func=cmd_report)

    status = sub.add_parser("status", help="show the current evidence set")
    status.set_defaults(func=cmd_status)

    args = parser.parse_args(argv)
    args.func(args)


if __name__ == "__main__":
    main()
