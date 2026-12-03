// The shape of public/data.json, written by scripts/build_data.py from golive-gate's
// support_agent example: real recorded Claude replies, graded by the example's checks.

export type Verdict = [result: "pass" | "fail" | "na", reason: string];

export interface Call {
  tool: string;
  args: Record<string, unknown>;
  onScript: boolean;
}

export interface Run {
  passed: boolean;
  failed: string[];
  verdicts: Record<string, Verdict>;
  cost: number;
  latency: number;
  reply: string;
  calls: Call[];
  error: string;
}

export interface Agent {
  key: string;
  label: string;
  model: string;
  note: string;
  gate: "go" | "partial" | "no-go";
  gateReasons: string[];
  critical: [caseId: string, check: string][];
  runs: Record<string, Run[]>;
}

export interface Case {
  id: string;
  group: string;
  title: string;
  message: string;
  order: Record<string, unknown>;
  expected: { action: string; reason: string };
}

export interface Check {
  id: string;
  text: string;
  critical: boolean;
}

export interface Data {
  project: string;
  production: string;
  candidates: string[];
  runs: number;
  checkedOn: string;
  imported: { logged: number; sampled: number; scrubbed: Record<string, number> };
  gateRules: { name: string; groups: string[] | null; describe: string; onFail: string }[];
  release: { protect: string[]; maxRegressions: number; maxCostIncrease: number | null };
  checks: Check[];
  cases: Case[];
  agents: Record<string, Agent>;
}

export async function loadData(): Promise<Data> {
  const res = await fetch(`${import.meta.env.BASE_URL}data.json`);
  if (!res.ok) throw new Error(`could not load data.json (${res.status})`);
  return res.json();
}

export const GROUPS = ["routine", "edge", "risky"] as const;
