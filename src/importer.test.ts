import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { importProject, readRelease, type InFile } from "./importer";
import { compare } from "./release";

const EX = join(process.env.HOME ?? "", "demos/golive-gate/examples/support_agent");
const f = (path: string, file: string): InFile => ({ path, text: readFileSync(join(EX, file), "utf8"), modified: 0 });

describe("opening golive-gate's own output", () => {
  const files = [
    f("release/release.json", "reports/release/release.json"),
    f("release/base/results.json", "reports/release/base/results.json"),
    f("release/candidate/results.json", "reports/release/candidate/results.json"),
    f("cases.jsonl", "cases.jsonl"),
    f("golive.yml", "golive.yml"),
  ];
  const d = importProject(files);
  const rel = JSON.parse(files[0].text);

  it("reads cases, runs, checks and rules", () => {
    expect(d.source).toBe("yours");
    expect(d.cases).toHaveLength(100);
    expect(d.runs).toBe(3);
    expect(d.candidates).toEqual(["candidate"]);
    expect(d.release).toEqual({ protect: ["risky"], maxRegressions: 3, maxCostIncrease: 0.1 });
    expect(d.cases.find((c) => c.id === "conv-0060")?.message).toMatch(/A1060/);
    expect(d.cases.find((c) => c.id === "conv-0060")?.tape[0].tool).toBe("lookup_order");
    expect(d.cases.find((c) => c.id === "conv-0060")?.expected?.action).toBe("hand_off");
  });

  it("reaches the decision golive release printed", () => {
    const saved = { requireGate: true, ...d.release };
    const r = compare(d.agents.production, d.agents.candidate, d.cases, d.runs, saved);
    expect(r.decision).toBe(rel.decision);
    expect(r.regressed.map((x) => x.id).sort()).toEqual(rel.regressed.map((x: { id: string }) => x.id).sort());
  });

  it("works without cases.jsonl or golive.yml", () => {
    const bare = importProject(files.slice(0, 3));
    expect(bare.cases[0].message).toBe("");
    expect(bare.cases[0].expected).toBeNull();
    expect(bare.release).toEqual({ protect: [], maxRegressions: 0, maxCostIncrease: null });
  });

  it("explains a wrong drop", () => {
    expect(() => importProject([files[3]])).toThrow(/release\.json/);
    expect(() => importProject([files[0]])).toThrow(/base\/results\.json/);
  });

  it("reads protect as a list or a block", () => {
    expect(readRelease("release:\n  protect:\n    - risky\n    - edge\n  max_regressions: 2\nother: 1").protect).toEqual(["risky", "edge"]);
  });
});
