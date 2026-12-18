import { ReportView } from "@/components/report-view";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { compact, full } from "@/lib/format";
import { getReport } from "@/lib/report";

export const metadata = {
  title: "The investigation · NOQA",
  description: "Suppression clusters, counterevidence and token ledgers across open-source Python repositories.",
};

function Empty() {
  return (
    <div className="shell py-24">
      <div className="eyebrow">The investigation</div>
      <h1 className="display mt-4 max-w-2xl text-[clamp(36px,5vw,60px)]">No evidence has been collected yet.</h1>
      <p className="prose-narrow mt-6">
        Run the engine first:{" "}
        <span className="mono text-[13px]">cd engine &amp;&amp; .venv/bin/noqascan run</span>. It clones the corpus,
        verifies every suppression with Ruff and writes <span className="mono text-[13px]">web/data/report.json</span>.
      </p>
    </div>
  );
}

export default function ReportPage() {
  const report = getReport();
  if (!report) {
    return (
      <>
        <SiteHeader current="report" />
        <main className="flex-1"><Empty /></main>
        <SiteFooter />
      </>
    );
  }

  const t = report.totals;
  const benchmark = report.benchmark;
  const overlap = report.overlap;
  const other = Object.entries(t.other_suppressions).filter(([, v]) => v > 0);
  const generated = new Date(report.meta.generated_at);

  return (
    <>
      <SiteHeader current="report" />
      <main className="flex-1">
        <section className="shell pt-12 sm:pt-16">
          <div className="eyebrow flex flex-wrap items-center gap-x-3 gap-y-1">
            <span style={{ color: "var(--signal)" }}>The investigation</span>
            <span aria-hidden>·</span>
            <span>astral-sh/ruff</span>
            <span aria-hidden>·</span>
            <span>{report.meta.model}</span>
          </div>
          <div className="mt-7 grid items-end gap-8 lg:grid-cols-[1fr_auto]">
            <h1 className="display max-w-3xl text-[clamp(40px,6vw,76px)]">
              Where developers draw the line.
            </h1>
            <div className="mono grid grid-cols-2 gap-x-8 gap-y-2 text-[10.5px] uppercase tracking-[0.08em] lg:justify-items-end" style={{ color: "var(--muted)" }}>
              <span>Generated</span>
              <span className="lg:text-right" style={{ color: "var(--ink-2)" }}>{generated.toISOString().slice(0, 10)}</span>
              <span>Repositories</span>
              <span className="lg:text-right" style={{ color: "var(--ink-2)" }}>{t.repos} pinned</span>
              <span>Python files</span>
              <span className="lg:text-right" style={{ color: "var(--ink-2)" }}>{full(t.python_files)}</span>
              <span>Mode</span>
              <span className="lg:text-right" style={{ color: "var(--ink-2)" }}>{report.meta.mode}</span>
            </div>
          </div>
          <p className="prose-narrow mt-6">
            Every <span className="mono text-[13px]"># noqa</span> in the corpus, joined to the code it silences,
            verified against Ruff, clustered structurally and packed into a single counted request for Savant.
            Nothing is estimated except the token counts, which use a public tokenizer and are labelled as such.
          </p>
        </section>

        <section className="shell mt-10">
          <div className="grid grid-cols-2 border-y sm:grid-cols-4" style={{ borderColor: "var(--line)" }}>
            {[
              [full(t.suppressions), "in-scope suppressions"],
              [full(t.verified), "verified by Ruff"],
              [full(t.active_warnings), "unsuppressed warnings"],
              [compact(t.evidence_tokens), "evidence tokens packed"],
            ].map(([value, label], i) => (
              <div key={label} className={`py-5 ${i % 2 === 1 ? "pl-4" : "pr-4"} sm:px-5 ${i === 0 ? "sm:pl-0" : ""}`}>
                <div className="num text-[20px] leading-none">{value}</div>
                <div className="eyebrow mt-2">{label}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="shell mt-10 pb-20">
          <ReportView report={report} />
        </section>

        {/* Context challenge */}
        <section className="hairline">
          <div className="shell py-16 sm:py-20">
            <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
              <div>
                <div className="eyebrow">The context challenge</div>
                <h2 className="display mt-4 text-[clamp(30px,3.8vw,46px)]">
                  Same evidence. Different amounts of it.
                </h2>
                <p className="prose-narrow mt-5">
                  The comparison runs the same task against retrieval at 32K and 128K, a map-reduce synthesis,
                  and Savant with the full request. Every strategy receives the same task and the same cluster ids;
                  only the amount of evidence differs. The bars are structural coverage: how much of the packed
                  evidence each strategy can even see. The comparison rows below come from actual runs, never
                  estimates.
                </p>
                <div className="mono mt-6 inline-flex items-center gap-2 border px-3 py-2 text-[10px] uppercase tracking-[0.08em]" style={{ borderColor: "var(--line-strong)", color: "var(--muted)" }}>
                  <span aria-hidden className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: "var(--amber)" }} />
                  model comparison: {benchmark.status === "not_run" ? "not run" : benchmark.status}
                </div>
              </div>
              <div className="border" style={{ borderColor: "var(--line)" }}>
                {benchmark.coverage.map((row) => (
                  <div key={row.strategy} className="border-b px-5 py-5 last:border-b-0" style={{ borderColor: "var(--line)" }}>
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="mono text-[12px]">{row.strategy}</span>
                      <span className="num text-[13px]">{row.coverage_pct.toFixed(1)}%</span>
                    </div>
                    <div className="meter mt-2.5">
                      <span style={{ width: `${Math.max(1.5, row.coverage_pct)}%` }} />
                    </div>
                    <div className="mt-2 text-[11px]" style={{ color: "var(--muted)" }}>{row.note}</div>
                  </div>
                ))}
                <div className="px-5 py-4 text-[11px]" style={{ color: "var(--muted)" }}>
                  Packed evidence: <span className="num">{full(benchmark.evidence_tokens ?? benchmark.total_evidence_tokens)}</span> tokens.
                </div>
              </div>
            </div>

            {benchmark.results.length ? (
              <div className="mt-12 overflow-x-auto border" style={{ borderColor: "var(--line)" }}>
                <table className="w-full min-w-[600px] border-collapse text-left">
                  <thead>
                    <tr className="mono text-[9.5px] uppercase tracking-[0.1em]" style={{ color: "var(--muted)" }}>
                      <th className="border-b px-4 py-3 font-normal" style={{ borderColor: "var(--line)" }}>Strategy</th>
                      <th className="border-b px-4 py-3 text-right font-normal" style={{ borderColor: "var(--line)" }}>Prompt tokens</th>
                      <th className="border-b px-4 py-3 text-right font-normal" style={{ borderColor: "var(--line)" }}>Findings</th>
                      <th className="border-b px-4 py-3 text-right font-normal" style={{ borderColor: "var(--line)" }}>Grounded</th>
                      <th className="border-b px-4 py-3 font-normal" style={{ borderColor: "var(--line)" }}>Verdicts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {benchmark.results.map((row) => (
                      <tr key={row.strategy} className="text-[12.5px]">
                        <td className="border-b px-4 py-3 mono text-[11.5px]" style={{ borderColor: "var(--line)" }}>{row.strategy}</td>
                        <td className="border-b px-4 py-3 text-right num" style={{ borderColor: "var(--line)" }}>{full(row.prompt_tokens)}</td>
                        <td className="border-b px-4 py-3 text-right num" style={{ borderColor: "var(--line)" }}>{row.findings}</td>
                        <td className="border-b px-4 py-3 text-right num" style={{ borderColor: "var(--line)" }}>{row.grounded_findings}</td>
                        <td className="border-b px-4 py-3 text-[10.5px]" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>{row.verdicts.join(", ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            {overlap ? (
              <div className="mt-14">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <div className="eyebrow" style={{ color: "var(--amber)" }}>Finding overlap · negative result</div>
                    <h3 className="display mt-2 text-[clamp(24px,2.8vw,34px)]">
                      Even with no evidence, it names every cluster.
                    </h3>
                  </div>
                  <p className="mono max-w-sm text-[10px] uppercase leading-relaxed tracking-[0.06em]" style={{ color: "var(--muted)" }}>
                    Retrieval baselines re-run with the exact analysis task, plus a closed-book control. Reference: {overlap.reference_findings} full-context findings.
                  </p>
                </div>
                <div className="mt-6 overflow-x-auto border" style={{ borderColor: "var(--line)" }}>
                  <table className="w-full min-w-[640px] border-collapse text-left">
                    <thead>
                      <tr className="mono text-[9.5px] uppercase tracking-[0.1em]" style={{ color: "var(--muted)" }}>
                        <th className="border-b px-4 py-3 font-normal" style={{ borderColor: "var(--line)" }}>Strategy</th>
                        <th className="border-b px-4 py-3 text-right font-normal" style={{ borderColor: "var(--line)" }}>Prompt tokens</th>
                        <th className="border-b px-4 py-3 text-right font-normal" style={{ borderColor: "var(--line)" }}>Findings</th>
                        <th className="border-b px-4 py-3 text-right font-normal" style={{ borderColor: "var(--line)" }}>Matched</th>
                        <th className="border-b px-4 py-3 text-right font-normal" style={{ borderColor: "var(--line)" }}>Overlap</th>
                        <th className="border-b px-4 py-3 text-right font-normal" style={{ borderColor: "var(--line)" }}>Unique</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overlap.results.map((row) => (
                        <tr key={row.strategy} className="text-[12.5px]">
                          <td className="border-b px-4 py-3 mono text-[11.5px]" style={{ borderColor: "var(--line)" }}>{row.strategy}</td>
                          <td className="border-b px-4 py-3 text-right num" style={{ borderColor: "var(--line)" }}>{full(row.prompt_tokens)}</td>
                          <td className="border-b px-4 py-3 text-right num" style={{ borderColor: "var(--line)" }}>{row.findings}</td>
                          <td className="border-b px-4 py-3 text-right num" style={{ borderColor: "var(--line)" }}>{row.matched_ids.length}/{overlap.reference_findings}</td>
                          <td className="border-b px-4 py-3 text-right num" style={{ borderColor: "var(--line)" }}>{row.overlap_pct}%</td>
                          <td className="border-b px-4 py-3 text-right num" style={{ borderColor: "var(--line)" }}>{row.unique_ids.length}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 max-w-2xl text-[11.5px] leading-relaxed" style={{ color: "var(--muted)" }}>
                  Matched counts how many full-context findings a strategy recovered. The closed-book row received
                  no repository evidence at all and still matched every cluster, because the task lists every
                  cluster id. The metric is saturated: it cannot distinguish context strategies, and it is shown
                  as a negative result rather than as support for the long-context request.
                </p>
              </div>
            ) : null}
          </div>
        </section>

        {/* Breadth */}
        {other.length ? (
          <section className="hairline">
            <div className="shell py-14">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <div className="eyebrow">Beyond Python</div>
                  <h2 className="display mt-3 text-[clamp(26px,3vw,36px)]">The same silence, other toolchains.</h2>
                </div>
                <p className="mono max-w-xs text-[10px] uppercase leading-relaxed tracking-[0.06em]" style={{ color: "var(--muted)" }}>
                  Counted, not verified. These are comments found while scanning the corpus.
                </p>
              </div>
              <div className="mt-8 grid grid-cols-2 gap-px border sm:grid-cols-4" style={{ borderColor: "var(--line)", background: "var(--line)" }}>
                {other.map(([kind, count]) => (
                  <div key={kind} className="p-4" style={{ background: "var(--paper)" }}>
                    <div className="num text-[22px]">{compact(count)}</div>
                    <div className="mono mt-1.5 text-[10px] uppercase tracking-[0.06em]" style={{ color: "var(--muted)" }}>{kind}</div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {/* Methodology */}
        <section className="hairline">
          <div className="shell grid gap-12 py-16 sm:py-20 lg:grid-cols-[0.85fr_1.15fr]">
            <div>
              <div className="eyebrow">Method &amp; limits</div>
              <h2 className="display mt-4 text-[clamp(28px,3.4vw,42px)]">What this report can and cannot say.</h2>
              <p className="prose-narrow mt-5 text-[14px]">
                Categories are heuristics over syntax, not model judgements. They are a map of the corpus,
                not a verdict on any single suppression. Model findings appear only when Savant has run, and are
                labelled as such.
              </p>
            </div>
            <div>
              <ol className="space-y-4">
                {report.methodology.map((item, i) => (
                  <li key={i} className="flex gap-4 text-[13.5px] leading-relaxed" style={{ color: "var(--ink-2)" }}>
                    <span className="mono shrink-0 pt-0.5 text-[10px]" style={{ color: "var(--signal)" }}>
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {item}
                  </li>
                ))}
              </ol>
              {Object.keys(report.meta.ruff_failures ?? {}).length ? (
                <div className="mt-8 border p-4" style={{ borderColor: "var(--line-strong)", background: "var(--amber-soft)" }}>
                  <div className="eyebrow" style={{ color: "var(--amber)" }}>Unavailable repositories</div>
                  <p className="mt-2 text-[12px] leading-relaxed" style={{ color: "var(--ink-2)" }}>
                    Ruff could not run in {Object.keys(report.meta.ruff_failures ?? {}).length} repositories, so
                    their suppressions are counted but never marked verified or obsolete:
                  </p>
                  <ul className="mono mt-2 space-y-1 text-[10.5px]" style={{ color: "var(--ink-2)" }}>
                    {Object.entries(report.meta.ruff_failures ?? {}).map(([name, error]) => (
                      <li key={name}>{name} · {error}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className="mt-8 border-t pt-5" style={{ borderColor: "var(--line)" }}>
                <div className="eyebrow">Pinned corpus</div>
                <div className="mt-3 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
                  {report.meta.repos.map((repo) => (
                    <div key={repo.name} className="flex items-baseline justify-between gap-3">
                      <span className="mono truncate text-[11px]">{repo.name}</span>
                      <span className="mono shrink-0 text-[10px]" style={{ color: "var(--muted)" }}>{repo.commit.slice(0, 7)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
