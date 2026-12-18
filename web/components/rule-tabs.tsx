"use client";

import { motion } from "motion/react";

export function RuleTabs({
  rules,
  active,
  onChange,
}: {
  rules: { code: string; label: string; suppressions: number }[];
  active: string;
  onChange: (code: string) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Lint rule"
      className="flex items-stretch gap-0 overflow-x-auto border-b"
      style={{ borderColor: "var(--line)" }}
    >
      {rules.map((rule) => {
        const selected = rule.code === active;
        return (
          <button
            key={rule.code}
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(rule.code)}
            className="rule-tab"
            data-active={selected}
          >
            <span className="flex items-baseline gap-2">
              <span style={{ fontWeight: 500 }}>{rule.code}</span>
              <span className="num text-[10px]" style={{ color: "var(--muted)" }}>
                {rule.suppressions}
              </span>
            </span>
            {selected ? (
              <motion.span
                layoutId="rule-indicator"
                className="indicator"
                transition={{ type: "spring", duration: 0.45, bounce: 0.15 }}
              />
            ) : null}
          </button>
        );
      })}
      <div className="ml-auto hidden items-center pr-1 sm:flex">
        <span className="eyebrow">Ruff · tracked rules</span>
      </div>
    </div>
  );
}
