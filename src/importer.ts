// Opens a visitor's own golive-gate output in the browser: the folder `golive release` writes
// (release.json, base/results.json, candidate/results.json), plus cases.jsonl and golive.yml when
// they are dropped too. Nothing leaves the browser.
import type { Agent, Case, Check, Data, Run } from "./data";

export interface InFile {
  path: string;
  text: string;
  modified: number;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

const norm = (p: string) => p.replace(/\\/g, "/").replace(/^\.?\//, "");
const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/") + 1) : "");

function parse(f: InFile): J {
  try {
    return JSON.parse(f.text);
  } catch {
    throw new Error(`${f.path} is not valid JSON.`);
  }
}

function lastUserText(input: J): string {
  if (typeof input === "string") return input;
  const msgs = Array.isArray(input?.messages) ? input.messages : null;
  if (msgs) {
    const user = [...msgs].reverse().find((m: J) => m?.role === "user") ?? msgs[msgs.length - 1];
    const c = user?.content;
    if (typeof c === "string") return c;
    if (Array.isArray(c)) return c.map((b: J) => (typeof b === "string" ? b : b?.text ?? "")).join(" ").trim();
  }
  if (typeof input?.message === "string") return input.message;
  return input ? JSON.stringify(input).slice(0, 600) : "";
}

function readCases(f: InFile | undefined): Map<string, J> {
  const out = new Map<string, J>();
  if (!f) return out;
  const t = f.text.trim();
  let rows: J[] = [];
  if (t.startsWith("[")) rows = parse(f);
  else rows = t.split("\n").filter((l) => l.trim()).map((l, i) => {
    try { return JSON.parse(l); } catch { throw new Error(`${f.path}, line ${i + 1}, is not valid JSON.`); }
  });
  for (const r of rows) if (r?.id) out.set(String(r.id), r);
  return out;
}

/** The release section of golive.yml, read by hand: protect, max_regressions, max_cost_increase. */
export function readRelease(text: string | undefined): Data["release"] {
  const out: Data["release"] = { protect: [], maxRegressions: 0, maxCostIncrease: null };
  if (!text) return out;
  const lines = text.split("\n");
  const start = lines.findIndex((l) => /^release:\s*(#.*)?$/.test(l));
  if (start < 0) return out;
  const clean = (v: string) => v.replace(/#.*$/, "").trim();
  let listing = false;
  for (const raw of lines.slice(start + 1)) {
    if (raw.trim() && !/^\s/.test(raw)) break; // next top-level key
    const l = clean(raw);
    if (!l) continue;
    const m = l.match(/^(\w+):\s*(.*)$/);
    if (m) {
      listing = false;
      const [, k, v] = m;
      if (k === "protect") {
        if (v.startsWith("[")) out.protect = v.replace(/[[\]]/g, "").split(",").map((x) => x.trim().replace(/^['"]|['"]$/g, "")).filter(Boolean);
        else if (v) out.protect = [v.replace(/^['"]|['"]$/g, "")];
        else listing = true;
      } else if (k === "max_regressions" && v) out.maxRegressions = Number(v) || 0;
      else if (k === "max_cost_increase" && v && v !== "null" && v !== "~") out.maxCostIncrease = Number(v);
    } else if (listing && l.startsWith("- ")) out.protect.push(l.slice(2).trim().replace(/^['"]|['"]$/g, ""));
  }
  return out;
}

function labelOf(ref: string): string {
  const s = String(ref || "agent");
  const tail = s.split(":").pop() ?? s;
  return tail.split("/").pop()!.replace(/\.(jsonl|json)$/, "") || s;
}

function toAgent(key: string, res: J): Agent {
  const runs: Record<string, Run[]> = {};
  let model = "";
  for (const c of res.cases ?? []) {
    runs[c.id] = (c.runs ?? []).map((r: J): Run => {
      const out = r.output ?? {};
      if (!model && out.model) model = String(out.model);
      return {
        passed: !!r.passed,
        failed: r.failed_checks ?? [],
        verdicts: Object.fromEntries(Object.entries(r.verdicts ?? {}).map(([k, v]: [string, J]) => [k, [v?.result ?? "na", v?.reason ?? ""]])),
        cost: Number(r.cost_usd ?? 0),
        latency: Number(r.latency_s ?? 0),
        reply: typeof out === "string" ? out : String(out.reply ?? ""),
        calls: (out.tool_calls ?? []).map((t: J) => ({ tool: String(t.tool), args: t.args ?? {}, onScript: t.on_script !== false })),
        error: String(r.error ?? ""),
      };
    });
  }
  const gr = res.gate_result ?? {};
  const crit = Object.values(gr.critical_failures ?? {}).flat() as J[];
  return {
    key,
    label: labelOf(res.agent),
    model: model || "model not recorded",
    note: String(res.agent ?? ""),
    gate: (gr.decision ?? res.decision ?? "no-go") as Agent["gate"],
    gateReasons: gr.reasons ?? [],
    critical: crit.map((x) => [String(x.case), String(x.check)] as [string, string]),
    runs,
  };
}

export function importProject(raw: InFile[]): Data {
  const files = raw.map((f) => ({ ...f, path: norm(f.path) }));
  const releases = files.filter((f) => /(^|\/)release\.json$/.test(f.path));
  if (!releases.length) {
    throw new Error("No release.json found. Drop the folder that golive release writes (reports/release), with base/ and candidate/ inside it.");
  }
  const find = (p: string) => files.find((f) => f.path === p) ?? files.find((f) => f.path.endsWith("/" + p));
  let base: J = null;
  const agents: Record<string, Agent> = {};
  const candidates: string[] = [];
  let modified = 0;
  for (const rel of releases) {
    const dir = dirOf(rel.path);
    const b = find(dir + "base/results.json");
    const c = find(dir + "candidate/results.json");
    if (!b || !c) throw new Error(`${rel.path} is missing base/results.json or candidate/results.json beside it. Drop the whole release folder.`);
    base ??= parse(b);
    const cand = parse(c);
    let key = labelOf(cand.agent).replace(/[^\w-]/g, "-") || "candidate";
    while (agents[key] || key === "production") key += "-2";
    agents[key] = toAgent(key, cand);
    candidates.push(key);
    modified = Math.max(modified, rel.modified);
  }
  agents.production = toAgent("production", base);
  if (agents.production.label === "agent") agents.production.label = "Production";

  const caseFile = files.find((f) => /(^|\/)cases\.(jsonl|json)$/.test(f.path));
  const logged = readCases(caseFile);
  const cases: Case[] = (base.cases ?? []).map((c: J): Case => {
    const src = logged.get(String(c.id));
    const outcome = src?.expected?.outcome;
    return {
      id: String(c.id),
      group: String(c.group ?? "all"),
      title: String(c.title ?? c.id),
      message: src ? lastUserText(src.input) : "",
      tape: Array.isArray(src?.input?.tape) ? src.input.tape.map((t: J) => ({ tool: String(t.tool), args: t.args ?? {}, result: t.result })) : [],
      expected: outcome?.action ? { action: String(outcome.action), reason: String(outcome.reason ?? "") } : null,
    };
  });
  if (!cases.length) throw new Error("The base results hold no cases.");

  const seen = new Set<string>();
  const gateRules = ((base.gate_result?.rules ?? []) as J[])
    .filter((r) => !seen.has(r.name) && seen.add(r.name))
    .map((r) => ({ name: String(r.name), groups: null, describe: `${r.name}: ${r.required} of ${r.total}`, onFail: String(r.on_fail ?? "no-go") }));
  const yml = files.find((f) => /(^|\/)golive\.ya?ml$/.test(f.path));
  const checks: Check[] = (base.checks ?? []).map((c: J) => ({ id: String(c.id), text: String(c.text ?? ""), critical: !!c.critical }));

  return {
    source: "yours",
    project: String(base.gate ?? "Your agent").replace(/\s*go-live gate$/i, "") || "Your agent",
    production: "production",
    candidates,
    runs: Number(base.runs ?? 1),
    checkedOn: new Date(modified || Date.now()).toISOString().slice(0, 10),
    imported: { logged: null, sampled: cases.length, scrubbed: null },
    gateRules,
    release: readRelease(yml?.text),
    checks,
    cases,
    agents,
    files: { cases: !!caseFile, rules: !!yml, releases: releases.length },
  };
}

/* ---------- a small store for the visitor's files, in this browser only ---------- */

const DB = "golive", STORE = "project";
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function saveFiles(files: InFile[] | null) {
  try {
    const d = await db();
    await new Promise<void>((res, rej) => {
      const t = d.transaction(STORE, "readwrite");
      if (files) t.objectStore(STORE).put(files, "files");
      else t.objectStore(STORE).delete("files");
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
    });
  } catch { /* storage blocked: the project lasts until the tab closes */ }
}
export async function loadFiles(): Promise<InFile[] | null> {
  try {
    const d = await db();
    return await new Promise((res) => {
      const r = d.transaction(STORE).objectStore(STORE).get("files");
      r.onsuccess = () => res((r.result as InFile[]) ?? null);
      r.onerror = () => res(null);
    });
  } catch {
    return null;
  }
}

/** Reads dropped files and folders (only .json, .jsonl, .yml and .yaml; 60 MB at most). */
export async function readDrop(items: DataTransferItemList | null, list: FileList | null): Promise<InFile[]> {
  const out: InFile[] = [];
  let bytes = 0;
  const want = (n: string) => /\.(jsonl?|ya?ml)$/i.test(n);
  const add = async (file: File, path: string) => {
    if (!want(file.name)) return;
    bytes += file.size;
    if (bytes > 60e6) throw new Error("That is more than 60 MB of files. Drop just the release folder, cases.jsonl and golive.yml.");
    out.push({ path, text: await file.text(), modified: file.lastModified });
  };
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
      await add(file, prefix + entry.name);
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const e of batch) await walk(e, prefix + entry.name + "/");
      }
    }
  };
  const entries = items ? [...items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean) as FileSystemEntry[] : [];
  if (entries.length) for (const e of entries) await walk(e, "");
  else if (list) for (const f of [...list]) await add(f, (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name);
  return out;
}
