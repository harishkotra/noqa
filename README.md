# NOQA

**Every ignored warning is feedback its maintainer never received.**

NOQA collects the warnings developers silence in open-source code, proves each one against the linter that raised it, and packs the whole investigation into a single long-context request for [SubQ Savant](https://subq.ai). The output is an evidence-backed report: where a lint rule may be missing an exception, where it should stay strict, and which suppressions no longer do anything.

Built for the Subquadratic hackathon. Python engine + Next.js report.

---

## Table of contents

- [The problem](#the-problem)
- [What the report says](#what-the-report-says)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [Pipeline, stage by stage](#pipeline-stage-by-stage)
- [The Savant request](#the-savant-request)
- [The report frontend](#the-report-frontend)
- [Context challenge](#context-challenge)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Quick start](#quick-start)
- [CLI](#cli)
- [Configuration](#configuration)
- [Fork and contribute](#fork-and-contribute)
- [Feature ideas](#feature-ideas)
- [Limitations](#limitations)
- [License](#license)

---

## The problem

A linter raises a warning. The developer decides it is wrong for this situation and writes a comment to make it stop:

```python
import sys
sys.path.insert(0, "vendor")

import project_module  # noqa: E402
```

The maintainer of the linter never hears about it. Across an ecosystem, those comments are a giant pile of product feedback that nobody reads. Counting them is easy. The hard part is telling a legitimate exception from a lazy suppression, and a legitimate exception from one that only looks legitimate until an exemption hides a real bug.

Can a single long-context pass uncover exceptions that targeted retrieval misses? The experiments below test that question.

## What the report says

Measured on 22 pinned Python repositories (47,828 Python files):

| Metric | Value |
|---|---:|
| `# noqa` comments collected | 10,539 |
| In-scope suppressions (E402 / B008 / RUF012) | 2,506 |
| Verified by Ruff | 1,419 |
| Obsolete suppressions | 18 |
| Unsuppressed warnings for tracked rules | 18,331 |
| Evidence packed into the E402 request | ~1.61M tokens |
| E402 suppressions / verified / clusters | 1,426 / 1,408 / 15 |
| Savant findings (E402 / B008 / RUF012) | 15 / 2 / 2 |

The E402 clusters include environment setup (210 suppressions across 3 repos), test configuration (98), `sys.path` setup (32), plugin registration (13), Alembic migration metadata (613) and Airflow DAG definitions (300). The last two are classified as maintainer preferences, not exemption candidates.

Other suppression comments counted for breadth, not verified: 8,709 `# type: ignore`, 2,399 `# pylint: disable`, 449 `# pyright: ignore`, 95 `# mypy: ignore`.

## How it works

1. **Collect** repositories at pinned commits.
2. **Extract** every suppression comment and join it to its AST statement, siblings and module.
3. **Verify** each one by running Ruff twice (normal, and with `--ignore-noqa`).
4. **Classify and cluster** structurally, with counterexamples from unsuppressed code.
5. **Pack** rule implementation, tests, examples, modules, counterevidence and issue history into one token-counted request.
6. **Ask** Savant for findings grounded in cluster ids, then validate and attach them.
7. **Report** everything as static JSON consumed by the Next.js UI.

## Architecture

```mermaid
flowchart TB
    subgraph Corpus["Pinned corpus"]
        R["22 repositories<br/>shallow clones at a commit"]
    end

    subgraph Engine["engine/ (Python)"]
        X["Extract<br/>tokenize + AST"]
        V["Verify<br/>Ruff --ignore-noqa"]
        C["Classify &amp; cluster<br/>+ counterevidence"]
        P["Pack<br/>one request per rule"]
        S["SubQ Savant"]
        G["Validate findings"]
        J["report.json"]
    end

    subgraph Web["web/ (Next.js)"]
        UI["Landing + /report"]
    end

    R --> X --> V --> C
    C --> P --> S --> G
    C --> J
    G --> J
    J --> UI
```

The Savant call is optional. Without an API key the engine still produces the full verified report and writes the exact request payload to `engine/out/request-<rule>.json`.

## Pipeline, stage by stage

### 1. Collect

`noqa_engine/collect.py` discovers clones under `engine/data/repos/`, records each commit and maps `owner/name` to the clone directory.

```python
def repo_dir(name: str) -> Path:
    candidates = [
        REPO_DIR / name.replace("/", "__", 1),
        REPO_DIR / name.replace("/", "_", 1),
        REPO_DIR / name,
    ]
    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    return candidates[0]
```

### 2. Extract

`noqa_engine/extract.py` tokenizes each Python file (so `# noqa` inside a string is not a suppression), then finds the smallest AST statement covering that line.

```python
NOQA_RE = re.compile(r"#\s*noqa\b(?::\s*([A-Za-z0-9_,\s]+))?", re.IGNORECASE)

def _noqa_comments(source: str) -> list[tuple[int, str, list[str]]]:
    for tok in tokenize.generate_tokens(io.StringIO(source).readline):
        if tok.type != tokenize.COMMENT:
            continue
        match = NOQA_RE.search(tok.string)
        ...
```

Each suppression carries its statement, enclosing function/class, up to eight preceding sibling statements, a dedented parseable block, and an annotated ±14-line context window. Nothing is model-generated at this stage.

### 3. Verify

`noqa_engine/verify.py` runs Ruff with `--ignore-noqa`, which reports every diagnostic that *would* fire, including silenced ones. A suppression matching one of those diagnostics is verified. A suppression whose named code no longer fires is obsolete.

```python
def apply_verification(repo, suppressions, suppressed, active, available=True):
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
```

A repository where Ruff cannot start is recorded as unavailable. Its suppressions are never marked verified *or* obsolete. This matters: an old Ruff that cannot parse a repo's config would otherwise turn every suppression there into a fake "obsolete".

### 4. Classify and cluster

Heuristics over syntax assign a category: `sys.path setup`, `environment setup`, `plot backend`, `test configuration`, `migration metadata`, `dag definition`, `plugin registration`, `optional dependency`, and so on. Suppressions are grouped by `(rule, category)` into clusters; each cluster gets diverse examples, counterexamples of the same pattern left unsuppressed, and a heuristic verdict. The report labels all of this as heuristic, never as model output.

### 5. Pack

`noqa_engine/pack.py` and `analyze.py` build one user message per rule. Every in-scope suppression contributes its context; each unique module is included in full, once, until the token budget is spent. Rule implementation, test fixtures, docs, unsuppressed comparisons and GitHub issue history are appended and counted with `tiktoken`.

```python
entry = f"--- {i['repo']}/{i['path']}:{i['line']} [{','.join(i['codes'])}]\n..."
spent += count_tokens(entry)
if full_modules and key not in seen_modules:
    module = _module(i["repo"], i["path"], modules)
    if module and spent + module_tokens <= token_budget:
        entry += f"\nfull module (truncated):\n```python\n{module}\n```"
```

### 6. Ask Savant

`noqa_engine/savant.py` is a thin OpenAI-compatible client. `analyze.py` appends the cluster list and an explicit task, requests JSON through a schema, and validates returned cluster ids against the real ones. Unknown ids are discarded and reported, never silently attached.

```python
payload = complete_json(request["system"], request["user"] + task, FINDING_SCHEMA)
valid_ids = {c["id"] for c in clusters}
findings = [f for f in payload.get("findings", []) if f.get("cluster_id") in valid_ids]
```

### 7. Report

`noqa_engine/report.py` assembles the JSON document consumed by the web app: corpus totals, per-rule metrics, clusters, evidence ledgers, Savant findings, benchmark coverage, methodology and generated fixtures.

## The Savant request

`subq-savant-1.4` is OpenAI-compatible with a 4M-token context window. NOQA sends a single request per rule. The E402 request for this corpus is ~1.61M tokens:

| Evidence | Tokens (cl100k, approximate) |
|---|---:|
| Rule implementation | 32,012 |
| Existing tests and fixtures | 1,706 |
| Suppressed code examples (all in-scope, full modules) | ~1.55M |
| Comparable unsuppressed examples | 2,586 |
| Historical issues and discussions | 3,239 |
| **Total request** | **~1.61M** |

Structured output is requested with a JSON schema:

```json
{
  "findings": [{
    "cluster_id": "e402-environment-setup",
    "verdict": "legitimate-preference",
    "confidence": 0.66,
    "rationale": "...",
    "narrowest_exemption": "...",
    "counterexample_conditions": ["..."]
  }]
}
```

The model only accepts `temperature=1`; the client defaults to that and allows `SUBQ_TEMPERATURE`. It also retries transient failures with backoff, refuses to retry 400/401/403/404, tolerates fenced JSON, and uses a 30-minute timeout for multi-million-token prompts.

## The report frontend

`web/` is a Next.js 16 App Router application with React 19 and Tailwind CSS 4.

- Server components read `web/data/report.json` from disk; no database.
- Client components handle rule tabs (animated indicator with Motion), expandable evidence clusters, and copy buttons.
- Design language: warm paper, ink, one vermillion signal colour; Instrument Serif display, Inter UI, JetBrains Mono for evidence. Reduced-motion is respected; focus states are visible; mobile layouts were verified at 390px.
- The report is precomputed at build time, so the app is a static frontend over a real investigation.

## Context challenge

### Blind import-order experiment

Open **/challenge** in the web app. The experiment mixes 12 generated three-file Python cases into about 3.93M estimated tokens of numbered source from 22 pinned repositories. A suppressed import follows an environment assignment. Moving it changes the result for an import-time snapshot and preserves it for a deferred read. Tests execute both orders. Neither the answer key nor case names enter the instructions. The controlled files are recognizable by directory and structure, so this measures a narrow tracing task. Natural discoveries require independent review.

Across seeds 17–19, 128K import tracing and the full corpus both contained 12/12 complete chains. File-level BM25 contained zero. **Coverage measures input availability only. Model performance remains unknown.** Prefix runs truncate a shuffled corpus at file boundaries. Matched runs keep every control in order while sampling background files. These use privileged selection to measure distraction. Compare retrieval against the full corpus separately.

From `engine/`, after generating state and checking out repositories locally, run

```sh
.venv/bin/python -m noqa_engine.challenge --prepare --seed 17
# Optional paid inference, using the configured Savant client
.venv/bin/python -m noqa_engine.challenge --seed 17 --live closed bm25 links matched128 matched1M matched2M 1M 2M 4M
```

Repeat with other seeds without rebuilding. Each run updates `web/data/challenge.json`. Cached responses, offsets, prompt hashes and summaries stay in `engine/out/<fingerprint>/`. Budget reserves 8,192 output tokens and estimates input with cl100k_base. Provider accounting can differ. A control earns credit once for the first exact ordered triple in supplied files with the correct prediction. Explanation presence is required, quality is ungraded. Give independent reviewers only `review.json` for natural claims. Check import resolution, timing, counterfactual and citation support against pinned files before joining decisions with `private-key.json`. Exclude claims with missing evidence. No natural recall denominator exists yet.

### Original cluster overlap

`noqascan bench` runs the same task with the same cluster ids under four strategies:

| Strategy | What it sees |
|---|---|
| 32K + retrieval | Priority-ordered evidence truncated at 32K tokens |
| 128K + retrieval | Same, at 128K |
| Map-reduce | Every chunk summarized in parallel, then synthesized |
| Savant, single request | Everything at once |

Measured on the E402 evidence:

| Strategy | Prompt tokens | Findings | Grounded |
|---|---:|---:|---:|
| 32K + retrieval | 33,033 | 1 | 1 |
| 128K + retrieval | 149,842 | 1 | 1 |
| Map-reduce | 75,471 | 7 | 7 |
| Savant, single request | 1,730,221 | 10 | 10 |

The report always shows structural coverage, and finding rows are added only after real runs; nothing is filled in by hand. Note that the benchmark task is terser than the main analysis task (cluster ids without labels or counts), so its finding counts are comparable across strategies but not directly to the main run's 15 findings.

### Finding overlap: a negative result

A second experiment re-ran the retrieval baselines with the exact analysis task and compared cluster ids against the 15 full-context findings, including a closed-book control:

| Strategy | Prompt tokens | Findings | Matched |
|---|---:|---:|---:|
| 32K + retrieval | 33,308 | 15 | 15/15 |
| 128K + retrieval | 150,117 | 15 | 15/15 |
| Closed book (no evidence) | 654 | 15 | 15/15 |

All three matched everything, including the run that received no repository evidence at all. Because the task prompt lists every cluster id, id matching measures prompt-following, not evidence use. This does **not** demonstrate a long-context advantage. A valid version has to hide the cluster list, map free-form findings back to clusters, and score grounding, counterexample quality and rationale rather than id presence.

## Tech stack

| Layer | Technology |
|---|---|
| Extraction | Python 3.11, `tokenize`, `ast` |
| Verification | [Ruff](https://docs.astral.sh/ruff/) CLI (0.17 for the submitted report) |
| Token accounting | `tiktoken` (cl100k) |
| Model access | `openai` Python SDK against SubQ's OpenAI-compatible API |
| Config | `python-dotenv` |
| CLI | `argparse`, packaged with `setuptools` |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| Motion | [Motion](https://motion.dev) (formerly Framer Motion) |
| Fonts | Instrument Serif, Inter, JetBrains Mono via `next/font` |
| Data | Static JSON (`web/data/report.json`) |

No vector database, no agent framework, no LangChain. The interesting part is the evidence, not the orchestration.

## Repository layout

```
noqa/
├── engine/
│   ├── noqa_engine/
│   │   ├── collect.py      discover pinned repositories
│   │   ├── extract.py      noqa comments → AST context
│   │   ├── verify.py       prove suppressions with Ruff
│   │   ├── pack.py         token accounting + request packing
│   │   ├── savant.py       OpenAI-compatible SubQ client
│   │   ├── analyze.py      task, schema, validation
│   │   ├── benchmark.py    context challenge
│   │   ├── report.py       JSON report + generated fixtures
│   │   ├── config.py       paths, rules, .env loading
│   │   └── cli.py          noqascan commands
│   ├── tests/              unit tests for extraction and packing
│   └── data/repos.txt      the corpus manifest
├── web/
│   ├── app/                landing, report, 404, design tokens
│   ├── components/         tabs, cluster table, ledger, code blocks
│   ├── lib/                JSON loading + formatting
│   └── data/report.json    precomputed investigation
├── .env.example
├── Makefile
└── README.md
```

## Quick start

Requirements: Python 3.10+, Node 20+, Git, and a current Ruff.

```bash
cp .env.example .env             # add SUBQ_API_KEY only when you want the model step

# engine
cd engine
python3 -m venv .venv
.venv/bin/pip install -e .
.venv/bin/noqascan run            # expects clones under data/repos

# web
cd ../web
npm install
npm run dev
```

The corpus manifest is `engine/data/repos.txt`. To add a repository:

```bash
git clone --depth 1 https://github.com/astral-sh/ruff engine/data/repos/astral-sh_ruff
```

`make setup`, `make run`, `make web` and `make test` wrap the common commands.

## CLI

```
noqascan run [--savant | --mock-savant]   collect, verify, pack, optionally analyze, write report
noqascan verify                          re-run Ruff verification and repack
noqascan reclassify                      refresh structural categories and repack
noqascan pack                            rebuild the Savant requests from saved evidence
noqascan analyze [--rule E402] [--mock]   run Savant on the current evidence set
noqascan bench [--rule E402] [--strategy NAME]
                                         run the context challenge
noqascan overlap [--rule E402]            re-run retrieval baselines and compare finding
                                         ids with the full-context analysis
noqascan report                          rebuild the web report from saved evidence
noqascan status                          show the current evidence set
```

## Configuration

`.env` is read from the repository root or `engine/.env` (the engine file wins on duplicates). Real environment variables always take precedence.

```bash
SUBQ_API_KEY=                # required only for the Savant step
SUBQ_BASE_URL=https://api.subq.ai/v1
SUBQ_MODEL=subq-savant-1.4
# SUBQ_TIMEOUT=1800
# RUFF_BIN=/path/to/ruff
```

## Fork and contribute

1. **Fork and clone**

   ```bash
   git clone https://github.com/<you>/noqa && cd noqa
   ```

2. **Set up both halves**

   ```bash
   make setup
   cp .env.example .env
   ```

3. **Add a corpus** (optional): shallow-clone repos into `engine/data/repos/` and list them in `engine/data/repos.txt`.

4. **Make a change, keep the evidence honest**
   - Run `cd engine && .venv/bin/python -m pytest -q`.
   - Run `cd web && npm run build` for the frontend.
   - If you change classification or verification, regenerate and inspect `web/data/report.json`.
   - Never hardcode a finding. If it is not measured, it belongs in the limitations, not the report.

5. **Open a PR** with the motivation, what you measured before/after, and any changes to the corpus.

Good conventions to follow: new behaviour gets a test; new categories get a recommendation entry in `report.RECOMMENDATIONS`; new evidence sources get a ledger key so token accounting stays complete; UI changes respect reduced motion and keyboard focus.

## Feature ideas

- **More languages.** Adapters for `// eslint-disable`, `// @ts-ignore`, `#[allow(clippy::...)]`, `@Suppress("...")`, `@SuppressWarnings`. The extraction interface is already rule-agnostic; each adapter needs its own parser and verifier.
- **Typed suppressions.** Verify `# type: ignore` with mypy/pyright: does the error actually exist there, and does removing the comment change anything?
- **Exemption synthesis.** Turn a cluster plus counterexamples into a candidate Ruff rule change and a patch, then evaluate it against held-out repositories.
- **Incremental index.** Cache per-file extraction and diagnostics in SQLite so a 22-repo rerun is seconds instead of minutes.
- **GitHub App.** Comment on PRs that add a suppression: "this code is also suppressed in N repositories; here is what they do differently."
- **Cluster explorer.** Faceted UI over categories, rules, repositories and verdicts, with a "show me only disagreements" filter for heuristic vs Savant.
- **Benchmark leaderboard.** Run the context challenge across models and record grounded findings, false positives and cost.
- **Overturned-precedent mode.** For rules with long issue histories, reconstruct which recorded objections have since expired.

## Limitations

- Frequency is not evidence of a bad rule. That is why clusters carry verdicts and counterevidence, not a single score.
- Categories are syntax heuristics: a hypothesis about intent, not a measurement of it.
- "Obsolete" means the code did not fire under the repository's effective Ruff configuration. A file excluded from linting can look obsolete.
- The corpus is Python and Ruff-centric; other suppression kinds are counted but not verified.
- Token counts use cl100k and are approximate for Savant's tokenizer.
- Coverage percentages describe how much evidence a strategy can see, not how good its conclusions are.
- Savant findings are model output. They are labelled, grounded in cluster ids, and should be read with the counterexample conditions attached.

## License

MITNC-1.1: MIT-style terms plus a No Capture clause.

Use, copy, modify, merge, publish, distribute and sell this freely, commercial use included.

It is not OSI open source. A lab that trains on public knowledge and then restricts public
research, or VIP-gates frontier models to a hand-picked few, is excluded from the license
until that conduct has been cured publicly for 30 consecutive days.

See [LICENSE](LICENSE) for the full text.
