"use client";

import { useState } from "react";
import { full } from "@/lib/format";
import type { Report } from "@/lib/report";
import { ClusterTable } from "./cluster-table";
import { RuleTabs } from "./rule-tabs";
import { TokenLedger } from "./token-ledger";

function Metric({ value, label, note }: { value: string; label: string; note?: string }) {
  return (
    <div className="px-4 py-6 first:pl-0 sm:px-6">
      <div className="num text-[clamp(24px,2.6vw,32px)] leading-none">{value}</div>
      <div className="eyebrow mt-2.5">{label}</div>
      {note ? (
        <div className="mono mt-1 text-[10px]" style={{ color: "var(--muted)" }}>{note}</div>
      ) : null}
    </div>
  );
}

export function ReportView({ report }: { report: Report }) {
  const initial = report.rules.reduce((a, b) => (b.suppressions > a.suppressions ? b : a)).code;
  const [active, setActive] = useState(initial);
  const rule = report.rules.find((r) => r.code === active) ?? report.rules[0];

  return (
    <div>
      <RuleTabs rules={report.rules} active={rule.code} onChange={setActive} />

      <div key={rule.code} className="reveal">
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b pt-6 pb-4" style={{ borderColor: "var(--line)" }}>
          <div>
            <h2 className="text-[20px] font-medium">{rule.label}</h2>
            <p className="mono mt-1 text-[10.5px] uppercase tracking-[0.08em]" style={{ color: "var(--muted)" }}>
              {rule.code} · {rule.clusters.length} structural clusters ·{" "}
              {rule.savant.status === "not_run"
                ? "Savant not run in this build"
                : rule.savant.status === "complete"
                  ? `Savant findings: ${rule.savant.findings}`
                  : `Savant: ${rule.savant.status}`}
            </p>
          </div>
          <span className="mono text-[10px] uppercase tracking-[0.08em]" style={{ color: "var(--muted)" }}>
            verified by Ruff CLI
          </span>
        </div>

        <div className="grid grid-cols-2 divide-x sm:grid-cols-4" style={{ borderColor: "var(--line)" }}>
          <Metric value={full(rule.suppressions)} label="suppressions" />
          <Metric value={full(rule.verified)} label="verified" note={`${rule.obsolete} obsolete`} />
          <Metric value={full(rule.repos)} label="repositories" />
          <Metric value={full(rule.active_warnings)} label="unsuppressed warnings" />
        </div>

        <div className="mt-8 grid gap-8 border p-5 lg:grid-cols-[1fr_320px]" style={{ borderColor: "var(--line)" }}>
          <TokenLedger ledger={rule.token_ledger} total={0} />
          <div className="border-t pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0" style={{ borderColor: "var(--line)" }}>
            <div className="eyebrow">What this buys</div>
            <p className="mt-2 text-[12.5px] leading-relaxed" style={{ color: "var(--ink-2)" }}>
              The rule&rsquo;s implementation and fixtures, real suppressed modules, comparable unsuppressed code and
              issue history, all in one inference. No retrieval query has to be guessed in advance.
            </p>
            <div className="mono mt-4 space-y-1.5 text-[10.5px]" style={{ color: "var(--muted)" }}>
              <div className="flex justify-between gap-3">
                <span>examples</span>
                <span>{full(rule.clusters.reduce((n, c) => n + c.examples.length, 0))}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span>counterexamples</span>
                <span>{full(rule.clusters.reduce((n, c) => n + c.counterexamples.length, 0))}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span>generated fixtures</span>
                <span>{full(rule.clusters.reduce((n, c) => n + c.tests.length, 0))}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-12 flex items-end justify-between gap-4">
          <div>
            <div className="eyebrow">Suppression clusters</div>
            <h3 className="display mt-2 text-[28px] sm:text-[34px]">What developers are silencing</h3>
          </div>
          <p className="mono hidden max-w-[240px] text-right text-[10px] leading-relaxed uppercase tracking-[0.06em] sm:block" style={{ color: "var(--muted)" }}>
            Expand a row for evidence, counterexamples and fixtures
          </p>
        </div>

        <div className="mt-6">
          <ClusterTable clusters={rule.clusters} />
        </div>
      </div>
    </div>
  );
}
