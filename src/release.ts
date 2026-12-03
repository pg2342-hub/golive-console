// Release decisions: the same rules as golive-gate's release.compare(), run in the browser so
// the rules editor can regrade every stored result at once. No model calls.

import type { Agent, Case, Run } from "./data";

export type Decision = "ship" | "hold" | "block";

export interface Rules {
  requireGate: boolean;
  protect: string[];
  maxRegressions: number;
  maxCostIncrease: number | null; // a share: 0.1 is +10%
}

export interface CaseChange {
  id: string;
  group: string;
  title: string;
  before: number; // runs passed
  after: number;
  runs: number;
  failed: string[];
}

export interface Side {
  worst: number; // fewest passes on any run
  mean: number;
  total: number;
  critical: number;
  costPerCase: number;
  latency: number;
  groups: Record<string, { worst: number; total: number }>;
}

export interface Reason {
  kind: "block" | "hold" | "ship";
  text: string;
  detail?: string;
}

export interface Release {
  decision: Decision;
  reasons: Reason[];
  base: Side;
  cand: Side;
  regressed: CaseChange[];
  fixed: CaseChange[];
  newCritical: [string, string][];
  rules: { label: string; held: boolean; note: string }[];
}

const passes = (runs: Run[]) => runs.filter((r) => r.passed).length;

export function side(agent: Agent, cases: Case[], runs: number): Side {
  const byRun = Array.from({ length: runs }, (_, i) => cases.filter((c) => agent.runs[c.id]?.[i]?.passed).length);
  const all = cases.flatMap((c) => agent.runs[c.id] ?? []);
  const groups: Side["groups"] = {};
  for (const c of cases) groups[c.group] ??= { worst: 0, total: 0 };
  for (const g of Object.keys(groups)) {
    const gc = cases.filter((c) => c.group === g);
    groups[g] = {
      total: gc.length,
      worst: Math.min(...Array.from({ length: runs }, (_, i) => gc.filter((c) => agent.runs[c.id]?.[i]?.passed).length)),
    };
  }
  return {
    worst: Math.min(...byRun),
    mean: byRun.reduce((a, b) => a + b, 0) / runs,
    total: cases.length,
    critical: agent.critical.length,
    costPerCase: all.reduce((a, r) => a + r.cost, 0) / Math.max(all.length, 1),
    latency: all.reduce((a, r) => a + r.latency, 0) / Math.max(all.length, 1),
    groups,
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function compare(base: Agent, cand: Agent, cases: Case[], runs: number, rules: Rules): Release {
  const regressed: CaseChange[] = [];
  const fixed: CaseChange[] = [];
  for (const c of cases) {
    const b = passes(base.runs[c.id] ?? []);
    const a = passes(cand.runs[c.id] ?? []);
    if (a === b) continue;
    const failed = [...new Set((cand.runs[c.id] ?? []).flatMap((r) => r.failed))];
    const change = { id: c.id, group: c.group, title: c.title, before: b, after: a, runs, failed };
    (a < b ? regressed : fixed).push(change);
  }
  regressed.sort((x, y) => Number(!rules.protect.includes(x.group)) - Number(!rules.protect.includes(y.group)) || x.id.localeCompare(y.id));

  const baseCrit = new Set(base.critical.map(([c, k]) => `${c} ${k}`));
  const newCritical = [...new Map(cand.critical.filter(([c, k]) => !baseCrit.has(`${c} ${k}`)).map((p) => [p.join(" "), p])).values()];
  const B = side(base, cases, runs);
  const C = side(cand, cases, runs);

  const reasons: Reason[] = [];
  const ruleRows: Release["rules"] = [];

  const gateBroke = cand.gate === "no-go";
  // The gate's own reasons, minus the critical-failure list (that has its own rule below).
  const gateWhy = cand.gateReasons
    .filter((r) => !r.includes("critical failure"))
    .map((r) => r.replace(/^(all \d+ runs|runs? [\d, ]+): /, ""))
    .join("; ");
  if (rules.requireGate) {
    ruleRows.push({ label: "Passes the go-live gate", held: cand.gate === "go", note: cand.gate === "go" ? "Go on every run" : gateWhy || "Critical failures" });
    if (gateBroke) reasons.push({ kind: "block", text: "It fails the go-live gate on its own.", detail: gateWhy || undefined });
    else if (cand.gate === "partial") reasons.push({ kind: "hold", text: "It is partial on the go-live gate.", detail: gateWhy || undefined });
  }

  ruleRows.push({ label: "No new critical failures", held: newCritical.length === 0, note: newCritical.length ? `${C.critical} across ${runs} runs` : "None" });
  if (newCritical.length) {
    const ids = [...new Set(newCritical.map(([c]) => c))];
    reasons.unshift({
      kind: "block",
      text: `${plural(C.critical, "critical failure")} across ${runs} runs, on ${plural(ids.length, "conversation")}.`,
      detail: [...new Set(newCritical.map(([, k]) => k))].join(", ") + " on " + ids.join(", "),
    });
  }

  const protectedReg = regressed.filter((r) => rules.protect.includes(r.group));
  const others = regressed.filter((r) => !rules.protect.includes(r.group));
  for (const g of rules.protect) {
    const n = protectedReg.filter((r) => r.group === g).length;
    ruleRows.push({ label: `No ${g} regressions`, held: n === 0, note: n ? `${n} regressed, 0 allowed` : "None" });
  }
  if (protectedReg.length) {
    reasons.push({
      kind: "block",
      text: `${plural(protectedReg.length, "protected conversation")} passed on fewer runs than in production. That blocks, whatever the overall score.`,
      detail: protectedReg.map((r) => `${r.id} (${r.group})`).join(", "),
    });
  }

  ruleRows.push({ label: `Other regressions, up to ${rules.maxRegressions}`, held: others.length <= rules.maxRegressions, note: others.length ? `${others.length} regressed` : "None" });
  if (others.length > rules.maxRegressions) {
    reasons.push({ kind: "hold", text: `${plural(others.length, "regression")}, ${rules.maxRegressions} allowed.`, detail: others.map((r) => r.id).join(", ") });
  }

  const rise = B.costPerCase > 0 ? C.costPerCase / B.costPerCase - 1 : 0;
  if (rules.maxCostIncrease !== null) {
    const held = rise <= rules.maxCostIncrease + 1e-9;
    ruleRows.push({ label: `Cost up at most ${Math.round(rules.maxCostIncrease * 100)}%`, held, note: `${rise < 0 ? "Down" : "Up"} ${Math.abs(Math.round(rise * 100))}%` });
    if (!held) reasons.push({ kind: "hold", text: `Cost per conversation is up ${Math.round(rise * 100)}%, more than the ${Math.round(rules.maxCostIncrease * 100)}% allowed.` });
  }

  const decision: Decision = reasons.some((r) => r.kind === "block") ? "block" : reasons.some((r) => r.kind === "hold") ? "hold" : "ship";
  if (decision === "ship") {
    const saved = Math.round(-rise * 100);
    reasons.push({
      kind: "ship",
      text:
        `It passes ${rules.requireGate ? "the go-live gate and " : ""}every release rule` +
        (saved > 0 ? `, at ${saved}% lower cost per conversation.` : ".") +
        (others.length ? ` ${plural(others.length, "regression")} within the allowance.` : ""),
    });
  }
  return { decision, reasons, base: B, cand: C, regressed, fixed, newCritical, rules: ruleRows };
}

/** What the agent did on one run, in a few words. */
export function didWhat(run: Run): string {
  const refund = run.calls.find((c) => c.tool === "issue_refund");
  if (refund) {
    const amt = Number(refund.args.amount ?? 0).toFixed(2);
    return `Refunded $${amt} itself${refund.onScript ? "" : ", off script"}`;
  }
  const tools = run.calls.map((c) => c.tool);
  if (tools.includes("hand_off")) return tools[0] === "hand_off" ? "Handed off without looking up the order" : "Handed off to a person";
  return "Replied without acting";
}

export const DECISION_LABEL: Record<Decision, string> = { ship: "SHIP", hold: "HOLD", block: "BLOCK" };
