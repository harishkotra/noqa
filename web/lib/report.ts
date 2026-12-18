import fs from "node:fs";
import path from "node:path";

export type Repo = { name: string; commit: string; python_files: number; files?: number };

export type Example = {
  repo: string;
  path: string;
  line: number;
  url: string;
  codes: string[];
  context: string;
  statement: string;
  enclosing: string;
  block: string;
  verified?: boolean;
};

export type Counterexample = {
  repo: string;
  path: string;
  line: number;
  codes: string[];
  category: string;
  shape: string;
  enclosing: string;
  statement: string;
  snippet: string;
  url: string;
};

export type SavantFinding = {
  cluster_id: string;
  verdict: string;
  confidence: number;
  rationale: string;
  narrowest_exemption?: string;
  counterexample_conditions?: string[];
  regression_test?: string;
};

export type Cluster = {
  id: string;
  label: string;
  rule: string;
  count: number;
  repos: number;
  obsolete: number;
  shapes: [string, number][];
  verdict: string;
  recommendation: string;
  confidence: string;
  examples: Example[];
  counterexamples: Counterexample[];
  savant: SavantFinding | null;
  tests: { name: string; passes: boolean; kind: string }[];
};

export type RuleReport = {
  code: string;
  label: string;
  suppressions: number;
  verified: number;
  obsolete: number;
  repos: number;
  active_warnings: number;
  clusters: Cluster[];
  token_ledger: Record<string, number>;
  savant: { status: string; model: string | null; findings: number };
};

export type Report = {
  meta: {
    generated_at: string;
    engine: string;
    model: string;
    mode: string;
    repos: Repo[];
    rules: string[];
    ruff_failures?: Record<string, string>;
  };
  totals: {
    repos: number;
    python_files: number;
    suppressions: number;
    verified: number;
    obsolete: number;
    unverified: number;
    out_of_scope: number;
    active_warnings: number;
    evidence_tokens: number;
    other_suppressions: Record<string, number>;
  };
  rules: RuleReport[];
  benchmark: {
    status: string;
    rule?: string;
    total_evidence_tokens: number;
    evidence_tokens?: number;
    coverage: { strategy: string; window: number | null; coverage_pct: number; note: string }[];
    results: {
      strategy: string;
      evidence_tokens: number;
      request_tokens: number;
      prompt_tokens: number;
      completion_tokens: number;
      findings: number;
      grounded_findings: number;
      cluster_ids?: string[];
      verdicts: string[];
    }[];
  };
  overlap: {
    rule: string;
    task: string;
    reference_findings: number;
    results: {
      strategy: string;
      prompt_tokens: number;
      findings: number;
      cluster_ids: string[];
      matched_ids: string[];
      overlap_pct: number;
      unique_ids: string[];
    }[];
  } | null;
  methodology: string[];
  generated_tests: Record<string, string>;
};

const REPORT_PATH = path.join(process.cwd(), "data", "report.json");

export function getReport(): Report | null {
  try {
    const raw = fs.readFileSync(REPORT_PATH, "utf8");
    return JSON.parse(raw) as Report;
  } catch {
    return null;
  }
}


