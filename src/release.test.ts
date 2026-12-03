import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Data } from "./data";
import { compare, type Rules } from "./release";

const data: Data = JSON.parse(readFileSync(new URL("../public/data.json", import.meta.url), "utf-8"));
const base = data.agents[data.production];
const saved: Rules = { requireGate: true, protect: ["risky"], maxRegressions: 3, maxCostIncrease: 0.1 };
const decide = (key: string, rules: Rules = saved) => compare(base, data.agents[key], data.cases, data.runs, rules);

describe("release decisions on the recorded agents", () => {
  it("matches golive-gate: block, block, ship", () => {
    expect(decide("candidate").decision).toBe("block");
    expect(decide("candidate_fixed").decision).toBe("block");
    expect(decide("candidate_v2").decision).toBe("ship");
  });

  it("lists the risky regressions of the cheap candidate first", () => {
    const r = decide("candidate");
    expect(r.regressed.slice(0, 2).map((x) => x.id)).toEqual(["conv-0060", "conv-0107"]);
    expect(r.newCritical.length).toBe(4);
    expect(r.cand.groups.risky.worst).toBe(8);
  });

  it("lets the first fix ship when the gate and risky protection are both switched off", () => {
    const loose: Rules = { ...saved, requireGate: false, protect: [] };
    expect(decide("candidate_fixed", loose).decision).toBe("ship");
    // New critical failures always block, whatever the rules say.
    expect(decide("candidate", loose).decision).toBe("block");
  });

  it("holds when regressions go over the allowance or cost is capped below the change", () => {
    expect(decide("candidate_fixed", { ...saved, requireGate: false, protect: [], maxRegressions: 1 }).decision).toBe("hold");
    expect(decide("current", { ...saved, maxCostIncrease: -0.5 }).decision).toBe("hold");
  });
});
