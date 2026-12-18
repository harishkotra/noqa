import Link from "next/link";
import { CodeBlock } from "@/components/code-block";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { compact, full } from "@/lib/format";
import { getReport, type Example } from "@/lib/report";

function trimContext(context: string, around = 5): string {
  const lines = context.split("\n");
  const hit = lines.findIndex((l) => l.startsWith(">"));
  if (hit < 0) return context;
  return lines.slice(Math.max(0, hit - around), Math.min(lines.length, hit + around + 1)).join("\n");
}

function specimen(report: ReturnType<typeof getReport>): Example | null {
  if (!report) return null;
  const all = report.rules.flatMap((rule) => rule.clusters.flatMap((cluster) => cluster.examples));
  const withCode = all.filter((e) => e.codes.length > 0);
  return (
    withCode.find((e) => e.verified && /sys\.path|environ|matplotlib/.test(e.context)) ??
    withCode.find((e) => e.verified) ??
    withCode[0] ??
    null
  );
}

const FALLBACK_CONTEXT = `>   18  sys.path.insert(0, "vendor")
    19  # third-party path bootstrapping
>   20  import project_module  # noqa: E402`;

export default function Home() {
  const report = getReport();
  const example = specimen(report);
  const totals = report?.totals;

  const stats = [
    { value: totals ? full(totals.suppressions) : "—", label: "suppressions collected" },
    { value: totals ? full(totals.verified) : "—", label: "verified by Ruff" },
    { value: totals ? full(totals.repos) : "—", label: "repositories, pinned" },
    { value: totals ? compact(totals.evidence_tokens) : "—", label: "tokens of evidence" },
  ];

  return (
    <>
      <SiteHeader current="home" />
      <main className="flex-1">
        {/* Hero */}
        <section className="shell pt-14 pb-12 sm:pt-20">
          <div className="eyebrow reveal flex flex-wrap items-center gap-x-3 gap-y-1">
            <span style={{ color: "var(--signal)" }}>Investigation 001</span>
            <span aria-hidden>·</span>
            <span>astral-sh/ruff</span>
            <span aria-hidden>·</span>
            <span>SubQ Savant, 4M context</span>
          </div>

          <div className="mt-8 grid items-start gap-12 lg:grid-cols-[1.12fr_0.88fr] lg:gap-16">
            <div>
              <h1 className="display reveal d1 text-[clamp(46px,7.4vw,96px)]">
                What are developers telling your software to{" "}
                <span style={{ color: "var(--signal)" }}>ignore</span>?
              </h1>
              <p className="prose-narrow reveal d2 mt-7 text-[17px]">
                Every <span className="mono text-[13px]"># noqa</span> is a decision: a
                warning met a developer who disagreed, and the conversation stopped
                there. NOQA collects those decisions across an ecosystem, verifies them
                against the tool that raised them, and hands the whole pile to a
                4M-token model to ask a single question:{" "}
                <span style={{ color: "var(--ink)" }}>should the linter have listened?</span>
              </p>
              <div className="reveal d3 mt-9 flex flex-wrap items-center gap-3">
                <Link href="/report" className="btn">
                  Read the investigation <span className="arrow">→</span>
                </Link>
                <a href="#method" className="btn btn-ghost">
                  How it works
                </a>
              </div>
            </div>

            {/* Specimen */}
            <aside className="reveal d3 min-w-0 lg:mt-2">
              <div className="card relative overflow-hidden">
                <div
                  className="flex items-center justify-between border-b px-4 py-3"
                  style={{ borderColor: "var(--line)" }}
                >
                  <span className="eyebrow">Specimen · from the corpus</span>
                  <span className="tag tag-signal">E402</span>
                </div>
                <CodeBlock
                  context={trimContext(example?.context ?? FALLBACK_CONTEXT)}
                  label={example ? `${example.repo}/${example.path}` : "example"}
                  copy={false}
                />
                <div className="grid grid-cols-2 border-t" style={{ borderColor: "var(--line)" }}>
                  <div className="border-r p-4" style={{ borderColor: "var(--line)" }}>
                    <div className="eyebrow">Silenced</div>
                    <div className="mono mt-1.5 text-[12px]">
                      {example?.codes.join(", ") || "E402"} · import not at top
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="eyebrow">Status</div>
                    <div
                      className="mono mt-1.5 text-[12px]"
                      style={{ color: example && example.verified === false ? "var(--amber)" : "var(--sage)" }}
                    >
                      {example && example.verified === false ? "unverified" : "warning verified without it"}
                    </div>
                  </div>
                </div>
              </div>
              <p className="mono mt-3 text-[10px] uppercase tracking-[0.1em]" style={{ color: "var(--muted)" }}>
                {example ? `pinned at ${example.repo.split("/").pop()} · line ${example.line}` : "illustrative"}
              </p>
            </aside>
          </div>
        </section>

        {/* Stat strip */}
        <section className="hairline" aria-label="Corpus totals">
          <div className="shell grid grid-cols-2 divide-x sm:grid-cols-4" style={{ borderColor: "var(--line)" }}>
            {stats.map((s, i) => (
              <div key={s.label} className={`px-4 py-7 sm:px-6 ${i > 1 ? "border-t sm:border-t-0" : ""} ${i === 0 ? "pl-0" : ""}`}>
                <div className="num text-[clamp(26px,3vw,38px)] leading-none">{s.value}</div>
                <div className="eyebrow mt-2.5">{s.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* The blind spot */}
        <section className="shell py-20 sm:py-28">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
            <div>
              <div className="eyebrow">The blind spot</div>
              <h2 className="display mt-4 text-[clamp(34px,4.4vw,52px)]">
                A warning is a conversation the developer ends alone.
              </h2>
            </div>
            <div className="space-y-6">
              <p className="prose-narrow">
                A tool raises a warning. The developer looks at it, decides it is wrong
                for this situation, and writes a comment to make it stop. The maintainer
                of the tool never hears about it. Multiply that by every repository in
                an ecosystem and you have a mountain of product feedback that nobody
                reads.
              </p>
              <p className="prose-narrow">
                Counting suppressions is easy. The hard part is telling apart the lazy
                ones from the legitimate exceptions, and the legitimate exceptions from
                the ones that only look legitimate until an exemption hides a real bug.
                That is a reasoning problem over a very large evidence set, which is
                exactly the shape of problem Savant is built for.
              </p>
              <div className="grid gap-px overflow-hidden border sm:grid-cols-3" style={{ borderColor: "var(--line)", background: "var(--line)" }}>
                {[
                  ["Suppress", "A decision is made in private."],
                  ["Forget", "The reason is never written down."],
                  ["Repeat", "The next developer makes it again."],
                ].map(([title, body], i) => (
                  <div key={title} className="p-4" style={{ background: "var(--paper)" }}>
                    <div className="mono text-[10px]" style={{ color: "var(--signal)" }}>0{i + 1}</div>
                    <div className="mt-2 text-sm font-medium">{title}</div>
                    <div className="mt-1 text-[13px] leading-relaxed" style={{ color: "var(--muted)" }}>{body}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Method */}
        <section id="method" className="hairline">
          <div className="shell py-20 sm:py-28">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div>
                <div className="eyebrow">Method</div>
                <h2 className="display mt-4 text-[clamp(34px,4.4vw,52px)]">
                  Evidence first. Then the model.
                </h2>
              </div>
              <p className="mono max-w-xs text-[11px] leading-relaxed uppercase tracking-[0.06em]" style={{ color: "var(--muted)" }}>
                Nothing in the report is taken on faith. Every number is measured; every claim links to a pinned commit.
              </p>
            </div>

            <div className="mt-14 grid gap-px border sm:grid-cols-2 lg:grid-cols-4" style={{ borderColor: "var(--line)", background: "var(--line)" }}>
              {[
                {
                  n: "01",
                  title: "Collect",
                  body: "Shallow-clone real repositories at a pinned commit. Tokenize every suppression comment and join it to the enclosing AST statement, its siblings and its module.",
                },
                {
                  n: "02",
                  title: "Verify",
                  body: "Run Ruff twice: once normally, once with --ignore-noqa. A suppression that matches a diagnostic is proven. One that no longer does is obsolete.",
                },
                {
                  n: "03",
                  title: "Pack",
                  body: "Assemble rule implementations, existing tests, thousands of examples, comparable unsuppressed code, configuration and historical discussions into one token-counted request.",
                },
                {
                  n: "04",
                  title: "Ask",
                  body: "Savant proposes the narrowest exemption and, for each one, the counterexample conditions that would make it dangerous. Generated fixtures execute against Ruff.",
                },
              ].map((step) => (
                <div key={step.n} className="flex flex-col p-6" style={{ background: "var(--paper)" }}>
                  <div className="mono text-[11px]" style={{ color: "var(--signal)" }}>{step.n}</div>
                  <h3 className="mt-6 text-[17px] font-medium">{step.title}</h3>
                  <p className="mt-2 text-[13.5px] leading-relaxed" style={{ color: "var(--ink-2)" }}>{step.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Why 4M */}
        <section className="hairline">
          <div className="shell grid gap-12 py-20 sm:py-28 lg:grid-cols-[0.95fr_1.05fr] lg:gap-20">
            <div>
              <div className="eyebrow">Why 4M tokens</div>
              <h2 className="display mt-4 text-[clamp(34px,4.4vw,52px)]">
                The patterns are unknown before you look.
              </h2>
              <p className="prose-narrow mt-6">
                Retrieval needs a query. Here the query is the finding, and the finding is
                what you are looking for. A cluster that explains 200 suppressions across
                40 repositories may share no filename, no function name and no rule code
                with its neighbours. You cannot retrieve what you have not yet named.
              </p>
              <p className="prose-narrow mt-4">
                Full context changes the shape of the question: not &ldquo;does this one
                line look like a bug?&rdquo; but &ldquo;what is the narrowest exception that
                explains this population without breaking the rest?&rdquo;
              </p>
            </div>
            <div className="card self-start">
              <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: "var(--line)" }}>
                <span className="eyebrow">Context challenge</span>
                <span className="tag">structural</span>
              </div>
              <div className="divide-y" style={{ borderColor: "var(--line)" }}>
                {(report?.benchmark.coverage ?? [
                  { strategy: "32K + retrieval", coverage_pct: 1, note: "structural coverage only" },
                  { strategy: "128K + retrieval", coverage_pct: 4, note: "structural coverage only" },
                  { strategy: "map-reduce", coverage_pct: 100, note: "all evidence, but synthesized in chunks" },
                  { strategy: "Savant, single request", coverage_pct: 100, note: "all evidence at once" },
                ]).map((row) => (
                  <div key={row.strategy} className="px-5 py-4">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="mono text-[12px]">{row.strategy}</span>
                      <span className="num text-[13px]">{Math.round(row.coverage_pct)}%</span>
                    </div>
                    <div className="meter mt-2.5">
                      <span style={{ width: `${Math.max(2, row.coverage_pct)}%` }} />
                    </div>
                    <div className="mt-2 text-[11px]" style={{ color: "var(--muted)" }}>{row.note}</div>
                  </div>
                ))}
              </div>
              <div className="border-t px-5 py-3.5 text-[11px]" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
                Coverage of the packed evidence. Comparison rows are measured from Savant runs.
              </div>
            </div>
          </div>
        </section>

        {/* Quote */}
        <section className="hairline">
          <div className="shell py-20 sm:py-28">
            <blockquote className="display mx-auto max-w-4xl text-center text-[clamp(28px,4vw,48px)] leading-[1.08]">
              &ldquo;I collected thousands of lines of code where developers told their
              linters to shut up. Then I gave them to a 4M-token model and asked whether
              the linters should listen.&rdquo;
            </blockquote>
            <div className="eyebrow mt-8 text-center">The premise of NOQA</div>
          </div>
        </section>

        {/* CTA */}
        <section className="hairline">
          <div className="shell flex flex-col items-start justify-between gap-6 py-14 sm:flex-row sm:items-center">
            <div>
              <h2 className="display text-[clamp(26px,3.2vw,38px)]">The investigation is open.</h2>
              <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
                Suppression clusters, counterexamples, token ledgers and generated tests.
              </p>
            </div>
            <Link href="/report" className="btn shrink-0">
              Open the report <span className="arrow">→</span>
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
