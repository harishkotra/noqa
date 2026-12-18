"use client";

import { useState } from "react";
import type { Cluster } from "@/lib/report";
import { CodeBlock } from "./code-block";

const VERDICT: Record<string, { label: string; className: string }> = {
  "candidate-exemption": { label: "exemption candidate", className: "tag-signal" },
  "legitimate-preference": { label: "preference", className: "" },
  "counterexample-risk": { label: "counterexample risk", className: "tag-amber" },
  "obsolete-suppression": { label: "obsolete", className: "tag-sage" },
  "possible-tool-defect": { label: "possible defect", className: "tag-amber" },
  unclassified: { label: "unclassified", className: "" },
};

function Verdict({ verdict }: { verdict: string }) {
  const v = VERDICT[verdict] ?? VERDICT.unclassified;
  return <span className={`tag ${v.className}`}>{v.label}</span>;
}

function Chevron() {
  return (
    <svg className="chevron" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
      <path d="M5 3l4 4-4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Cluster({ cluster, index }: { cluster: Cluster; index: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        className="cluster-row"
        data-open={open}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="flex min-w-0 items-baseline gap-3">
          <span className="mono shrink-0 text-[10px]" style={{ color: "var(--muted)" }}>
            {String(index + 1).padStart(2, "0")}
          </span>
          <span className="truncate text-[14px] font-medium">{cluster.label}</span>
        </span>
        <span className="num text-right text-[14px]">{cluster.count}</span>
        <span className="num col-repos text-right text-[12px]" style={{ color: "var(--muted)" }}>
          {cluster.repos}
        </span>
        <span className="col-verdict flex items-center gap-1.5">
          <Verdict verdict={cluster.savant?.verdict ?? cluster.verdict} />
          {cluster.savant ? (
            <span className="mono text-[8.5px] uppercase" title="Verdict from Savant" style={{ color: "var(--signal)" }}>
              S
            </span>
          ) : null}
        </span>
        <span className="flex justify-end">
          <Chevron />
        </span>
      </button>

      <div className="cluster-panel" data-open={open}>
        <div>
          <div className="px-2 pb-8 pt-2 sm:px-10">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <p className="max-w-2xl text-[13.5px] leading-relaxed" style={{ color: "var(--ink-2)" }}>
                {cluster.recommendation}
              </p>
              <div className="mono flex shrink-0 items-center gap-4 text-[10px] uppercase tracking-[0.08em]" style={{ color: "var(--muted)" }}>
                <span>{cluster.repos} repos</span>
                {cluster.obsolete > 0 ? <span style={{ color: "var(--sage)" }}>{cluster.obsolete} obsolete</span> : null}
              </div>
            </div>

            {cluster.savant ? (
              <div className="mt-5 border-l-2 py-1 pl-4" style={{ borderColor: "var(--signal)" }}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="eyebrow" style={{ color: "var(--signal)" }}>Savant&rsquo;s read</span>
                  <Verdict verdict={cluster.savant.verdict} />
                  <span className="mono text-[10px]" style={{ color: "var(--muted)" }}>
                    confidence {Math.round(cluster.savant.confidence * 100)}%
                  </span>
                </div>
                <p className="mt-2 max-w-3xl text-[13.5px] leading-relaxed">{cluster.savant.rationale}</p>
                {cluster.savant.narrowest_exemption ? (
                  <p className="mt-2 text-[13px]" style={{ color: "var(--ink-2)" }}>
                    <span className="mono text-[10px] uppercase tracking-[0.08em]" style={{ color: "var(--muted)" }}>
                      narrowest exemption ·{" "}
                    </span>
                    {cluster.savant.narrowest_exemption}
                  </p>
                ) : null}
                {cluster.savant.counterexample_conditions?.length ? (
                  <ul className="mt-3 space-y-1">
                    {cluster.savant.counterexample_conditions.map((c) => (
                      <li key={c} className="flex gap-2 text-[12.5px]" style={{ color: "var(--ink-2)" }}>
                        <span style={{ color: "var(--signal)" }}>×</span>
                        {c}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              {cluster.examples.map((example) => (
                <div key={`${example.repo}-${example.path}-${example.line}`} className="min-w-0">
                  <div className="mb-1.5 flex items-baseline justify-between gap-3">
                    <a
                      href={example.url}
                      target="_blank"
                      rel="noreferrer"
                      className="mono truncate text-[10.5px] hover:underline"
                      style={{ color: "var(--ink-2)" }}
                    >
                      {example.repo}/{example.path}:{example.line}
                    </a>
                    <span className="mono shrink-0 text-[9.5px] uppercase tracking-[0.06em]" style={{ color: "var(--muted)" }}>
                      {example.enclosing}
                    </span>
                  </div>
                  <CodeBlock context={example.context} maxHeight={280} />
                </div>
              ))}
            </div>

            {cluster.counterexamples.length ? (
              <div className="mt-8">
                <div className="flex items-center gap-3">
                  <span className="eyebrow">Counterevidence · same pattern, not suppressed</span>
                  <span className="flex-1 border-t" style={{ borderColor: "var(--line)" }} />
                </div>
                <div className="mt-3 grid gap-3 lg:grid-cols-2">
                  {cluster.counterexamples.map((c) => (
                    <div key={`${c.repo}-${c.path}-${c.line}`} className="border p-3" style={{ borderColor: "var(--line)" }}>
                      <div className="flex items-baseline justify-between gap-3">
                        <a href={c.url} target="_blank" rel="noreferrer" className="mono truncate text-[10.5px] hover:underline">
                          {c.repo}/{c.path}:{c.line}
                        </a>
                        <span className="mono shrink-0 text-[9.5px] uppercase" style={{ color: "var(--muted)" }}>
                          {c.codes.join(",")}
                        </span>
                      </div>
                      <pre
                        className="mt-2 overflow-x-auto whitespace-pre font-mono text-[10.5px] leading-[1.65]"
                        style={{ color: "var(--ink-2)" }}
                      >
                        {c.snippet}
                      </pre>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {cluster.tests.length ? (
              <div className="mt-8 border-t pt-4" style={{ borderColor: "var(--line)" }}>
                <span className="eyebrow">Generated fixtures</span>
                <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
                  {cluster.tests.map((t) => (
                    <span key={t.name} className="mono flex items-center gap-2 text-[10.5px]" style={{ color: "var(--ink-2)" }}>
                      <span
                        aria-hidden
                        className="inline-block h-1.5 w-1.5 rounded-full"
                        style={{ background: t.passes ? "var(--sage)" : "var(--signal)" }}
                      />
                      {t.kind}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ClusterTable({ clusters }: { clusters: Cluster[] }) {
  if (!clusters.length) {
    return (
      <div className="border p-10 text-center" style={{ borderColor: "var(--line)" }}>
        <p className="text-[15px]" style={{ color: "var(--ink-2)" }}>
          No suppressions for this rule in the corpus.
        </p>
        <p className="mt-1.5 text-[12.5px]" style={{ color: "var(--muted)" }}>
          Nothing was found, which is not the same as nothing existing. The active warnings below were still measured.
        </p>
      </div>
    );
  }
  return (
    <div className="border-b" style={{ borderColor: "var(--line)" }}>
      <div
        className="hidden items-center gap-4 border-t px-2 py-2.5 mono text-[9.5px] uppercase tracking-[0.1em] sm:grid"
        style={{ gridTemplateColumns: "minmax(0,1fr) 88px 72px 150px 28px", color: "var(--muted)" }}
      >
        <span>Pattern</span>
        <span className="text-right">Count</span>
        <span className="text-right">Repos</span>
        <span>Verdict</span>
        <span />
      </div>
      {clusters.map((cluster, i) => (
        <Cluster key={cluster.id} cluster={cluster} index={i} />
      ))}
    </div>
  );
}
