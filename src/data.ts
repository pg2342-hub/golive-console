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

export interface Tape {
  tool: string;
  args: Record<string, unknown>;
  result: unknown;
}

export interface Case {
  id: string;
  group: string;
  title: string;
  message: string; // the logged customer message, when cases.jsonl was provided
  tape: Tape[]; // tool results recorded when the conversation happened
  expected: { action: string; reason: string } | null; // the reviewed answer, when known
}

export interface Check {
  id: string;
  text: string;
  critical: boolean;
}

export interface Data {
  source: "sample" | "yours";
  project: string;
  production: string;
  candidates: string[];
  runs: number;
  checkedOn: string;
  imported: { logged: number | null; sampled: number; scrubbed: Record<string, number> | null };
  gateRules: { name: string; groups: string[] | null; describe: string; onFail: string }[];
  release: { protect: string[]; maxRegressions: number; maxCostIncrease: number | null };
  checks: Check[];
  cases: Case[];
  agents: Record<string, Agent>;
  files?: { cases: boolean; rules: boolean; releases: number }; // what a visitor dropped
}

export async function loadData(): Promise<Data> {
  const res = await fetch(`${import.meta.env.BASE_URL}data.json`);
  if (!res.ok) throw new Error(`could not load data.json (${res.status})`);
  const raw = await res.json();
  // the sample's recorded order lookup becomes a general list of recorded tool results
  raw.cases = raw.cases.map((c: Case & { order?: Record<string, unknown> }) => {
    const { order, ...rest } = c;
    return { ...rest, tape: order ? [{ tool: "lookup_order", args: { order_id: order.order_id }, result: order }] : [] };
  });
  return { ...raw, source: "sample" };
}

const ORDER = ["routine", "edge", "risky"];
/** The case groups in a sensible order: the sample's three first, then any others as they appear. */
export function groupsOf(d: Data): string[] {
  const seen = [...new Set(d.cases.map((c) => c.group))];
  return [...ORDER.filter((g) => seen.includes(g)), ...seen.filter((g) => !ORDER.includes(g))];
}
