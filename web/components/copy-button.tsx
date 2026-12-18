"use client";

import { useEffect, useState } from "react";

export function CopyButton({ text, dark = false, label = "copy" }: { text: string; dark?: boolean; label?: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      aria-label={copied ? "Copied" : "Copy to clipboard"}
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => setCopied(true)).catch(() => {});
      }}
      className="mono inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.1em] transition-colors duration-150"
      style={{ color: dark ? "var(--code-muted)" : "var(--muted)" }}
    >
      <span
        aria-hidden
        className="inline-block h-1.5 w-1.5 rounded-full transition-colors duration-150"
        style={{ background: copied ? "var(--sage)" : "currentColor" }}
      />
      {copied ? "copied" : label}
    </button>
  );
}
