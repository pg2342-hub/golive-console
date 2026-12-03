"""Build public/data.json from golive-gate's support_agent example.

Replays the four recorded Claude agents (cassettes, no model calls), grades every run with the
example's checks and gate, and keeps what the console shows: cases, per-run verdicts, tool
calls, replies, cost and latency. Run with a Python that has golive-gate installed:

    python scripts/build_data.py ~/demos/golive-gate/examples/support_agent
"""

import json
import sys
from pathlib import Path

from golive_gate import evaluate, run_eval
from golive_gate.config import load_project

EXAMPLE = Path(sys.argv[1]).expanduser().resolve()
OUT = Path(__file__).resolve().parents[1] / "public" / "data.json"

AGENTS = [
    ("current", "Sonnet 5.5, full policy prompt", "claude-sonnet-5-5", "In production"),
    ("candidate", "Haiku 5.5, short prompt", "claude-haiku-5-5", "Cheaper model, prompt cut down to save tokens"),
    ("candidate_fixed", "Haiku 5.5, hard rules back in", "claude-haiku-5-5", "The short prompt with the fraud, $200 and other-card rules written back in"),
    ("candidate_v2", "Haiku 5.5, short prompt + process rules", "claude-haiku-5-5", "The fix, plus: look the order up first, and refund damaged items at any age"),
]


def short_args(tool, args):
    if tool == "hand_off":
        return {"order_id": args.get("order_id"), "reason": args.get("reason", "")}
    return args


project = load_project(EXAMPLE / "golive.yml")
cases_out = []
for c in project.cases:
    msgs = c.input["messages"]
    cases_out.append(
        {
            "id": c.id,
            "group": c.group,
            "title": c.title,
            "message": msgs[-1]["content"],
            "order": c.input["tape"][0]["result"],
            "expected": {"action": c.expected["outcome"]["action"], "reason": c.expected["outcome"]["reason"]},
        }
    )

agents_out = {}
for key, label, model, note in AGENTS:
    p = load_project(EXAMPLE / "golive.yml", agent=f"cassette:recordings/{key}.jsonl")
    result = run_eval(p.agent, p.cases, p.checks, runs=p.runs)
    outcome = evaluate(p.gate, result)
    runs = {}
    for cr in result.case_runs:
        out = cr.output or {}
        runs.setdefault(cr.case_id, []).append(
            {
                "passed": cr.passed,
                "failed": cr.failed_checks,
                "verdicts": {k: [v.result, v.reason] for k, v in cr.verdicts.items()},
                "cost": round(cr.cost_usd, 6),
                "latency": round(cr.latency_s, 3),
                "reply": out.get("reply", ""),
                "calls": [
                    {"tool": t["tool"], "args": short_args(t["tool"], t["args"]), "onScript": t["on_script"]}
                    for t in out.get("tool_calls", [])
                ],
                "error": cr.error,
            }
        )
    agents_out[key] = {
        "key": key,
        "label": label,
        "model": model,
        "note": note,
        "gate": outcome.decision,
        "gateReasons": outcome.reasons,
        "critical": [[case, check] for fails in outcome.critical.values() for case, check in fails],
        "runs": runs,
    }

data = {
    "project": "Support agent",
    "production": "current",
    "candidates": ["candidate_v2", "candidate_fixed", "candidate"],
    "runs": project.runs,
    "checkedOn": "2026-12-02",
    "imported": {"logged": 400, "sampled": len(project.cases), "scrubbed": {"email": 161, "phone": 37, "card": 7}},
    "gateRules": [{"name": r.name, "groups": r.groups, "describe": r.describe(sum(1 for c in project.cases if r.groups is None or c.group in r.groups)), "onFail": r.on_fail} for r in project.gate.rules],
    "release": {
        "protect": list(project.release_rules.protect),
        "maxRegressions": project.release_rules.max_regressions,
        "maxCostIncrease": project.release_rules.max_cost_increase,
    },
    "checks": [{"id": c.id, "text": c.text, "critical": c.critical} for c in project.checks],
    "cases": cases_out,
    "agents": agents_out,
}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"wrote {OUT} ({OUT.stat().st_size // 1024} KB)")
for k, a in agents_out.items():
    print(k, a["gate"], len(a["critical"]), "critical")
