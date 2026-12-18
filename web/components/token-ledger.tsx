import { compact, full } from "@/lib/format";

const SHADES = ["#16130d", "#3d3529", "#6b5f4b", "#a08f72", "#d9471f", "#c9bfa9"];

const SHORT: Record<string, string> = {
  "rule implementation": "rule implementation",
  "existing tests and fixtures": "tests & fixtures",
  "suppressed code examples": "suppressed examples",
  "comparable unsuppressed examples": "comparable code",
  "historical issues and discussions": "issue history",
  "configuration and documentation": "config & docs",
};

export function TokenLedger({
  ledger,
  total,
  context = 4_000_000,
}: {
  ledger: Record<string, number>;
  total: number;
  context?: number;
}) {
  const entries = Object.entries(ledger).filter(([, v]) => v > 0);
  const sum = entries.reduce((acc, [, v]) => acc + v, 0) || 1;
  if (!entries.length) {
    return (
      <div>
        <span className="eyebrow">Evidence ledger · one request</span>
        <p className="mt-3 text-[12.5px]" style={{ color: "var(--muted)" }}>
          No evidence was packed for this rule in this build.
        </p>
      </div>
    );
  }
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <span className="eyebrow">Evidence ledger · one request</span>
        <span className="mono text-[11px]" style={{ color: "var(--muted)" }}>
          {compact(sum)} of 4M context ({((sum / context) * 100).toFixed(1)}%)
        </span>
      </div>
      <div className="mt-3 flex h-2.5 w-full overflow-hidden" style={{ background: "var(--paper-2)" }}>
        {entries.map(([key, value], i) => (
          <span
            key={key}
            title={`${key}: ${full(value)}`}
            style={{ width: `${(value / sum) * 100}%`, background: SHADES[i % SHADES.length] }}
          />
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
        {entries.map(([key, value], i) => (
          <div key={key} className="flex items-baseline gap-2">
            <span
              aria-hidden
              className="mt-0.5 inline-block h-2 w-2 shrink-0"
              style={{ background: SHADES[i % SHADES.length] }}
            />
            <span className="truncate text-[11px]" title={key} style={{ color: "var(--ink-2)" }}>{SHORT[key] ?? key}</span>
            <span className="num ml-auto text-[11px]" style={{ color: "var(--muted)" }}>{compact(value)}</span>
          </div>
        ))}
      </div>
      {total ? (
        <div className="mono mt-4 text-[10px] uppercase tracking-[0.08em]" style={{ color: "var(--muted)" }}>
          Full request: {full(total)} tokens including instructions
        </div>
      ) : null}
    </div>
  );
}
