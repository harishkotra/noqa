# NOQA demo notes

## The one sentence

Every `# noqa` is a piece of product feedback a linter maintainer never received. NOQA collects it, proves it with Ruff, and gives the whole population to a 4M-token model in one request.

## What to show (3 minutes)

1. **Landing page** (`/`) — the headline, then the specimen card: a real suppressed line from the corpus, with the note that the warning was verified to fire without the comment.
2. **The report** (`/report`) — point at the corpus strip: repositories pinned, suppressions, verified, evidence tokens.
3. **E402 tab** — expand the `sys.path setup` or `environment setup` cluster. Show:
   - real source with the `# noqa` line highlighted,
   - links to the exact file at the pinned commit,
   - counterevidence: the same shape left unsuppressed elsewhere,
   - the generated positive/negative fixtures and whether they pass.
4. **The token ledger** — 1.5M+ tokens of real evidence in one request, with the breakdown. Then the coverage panel: 32K retrieval sees ~2%, 128K ~8%, full context sees all of it.
5. **The honesty bit** (say it out loud) — categories are heuristics and Savant findings are labelled. The context benchmark is real but does not prove 4M is necessary: the finding-overlap metric is saturated, since a closed-book run with no evidence matched all 15 clusters. The report says so.

## Commands

```bash
# engine, from the repo root
cd engine
.venv/bin/noqascan status
.venv/bin/noqascan run --savant        # full run with a SUBQ_API_KEY
.venv/bin/noqascan analyze --rule E402 # only the model step
.venv/bin/noqascan bench --rule E402   # context challenge
.venv/bin/noqascan verify              # re-prove suppressions with Ruff
.venv/bin/noqascan report              # rebuild the web data

# web
cd ../web && npm run dev
```

## Numbers to quote (regenerate after each corpus change)

Read them from `web/data/report.json` → `totals`. Never quote them from this file.

- repositories, Python files
- in-scope suppressions, verified, obsolete
- evidence tokens packed
- other suppression comments counted (`type: ignore`, `pylint: disable`, ...)

## Launch post template

> I collected [N] lines of code where developers told their linters to shut up.
> Then I gave them to a 4M-token model and asked whether the linters should listen.
>
> [N] repositories. [N] suppressions. [N] verified with Ruff. [N] tokens in a single request.
>
> Built NOQA with @subquadratic Savant.
>
> #BuiltWithSavant #contest
