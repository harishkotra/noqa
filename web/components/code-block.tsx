import { CopyButton } from "./copy-button";

type Props = {
  context: string;
  label?: string;
  copy?: boolean;
  maxHeight?: number;
};

const LINE = /^([> ])\s*(\d+)\s{2}(.*)$/;

function CodeLine({ marker, number, text }: { marker: string; number: string; text: string }) {
  const hit = marker === ">";
  const idx = text.search(/#\s*noqa/i);
  return (
    <span className={`code-line${hit ? " hit" : ""}`}>
      <span className="ln">{number}</span>
      {idx >= 0 ? (
        <>
          {text.slice(0, idx)}
          <span style={{ color: hit ? "#f2a48c" : "#b8af9d" }}>{text.slice(idx)}</span>
        </>
      ) : (
        text
      )}
    </span>
  );
}

export function CodeBlock({ context, label, copy = true, maxHeight }: Props) {
  const lines = context.split("\n");
  return (
    <div className="code group relative">
      {label ? (
        <div
          className="flex items-center justify-between border-b px-4 py-2.5 mono text-[10px] uppercase tracking-[0.1em]"
          style={{ borderColor: "rgba(239,233,220,0.12)", color: "var(--code-muted)" }}
        >
          <span className="min-w-0 truncate">{label}</span>
          {copy ? <CopyButton text={lines.join("\n")} dark /> : null}
        </div>
      ) : null}
      <pre style={maxHeight ? { maxHeight, overflowY: "auto" } : undefined}>
        {lines.map((line, i) => {
          const match = line.match(LINE);
          if (!match) return <span key={i} className="code-line">{line}</span>;
          return <CodeLine key={i} marker={match[1]} number={match[2]} text={match[3]} />;
        })}
      </pre>
    </div>
  );
}
