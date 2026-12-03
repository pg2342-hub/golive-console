import { useState } from "react";
import { go, href, useApp } from "./app";
import { GROUPS, type Case, type Run } from "./data";
import { didWhat, DECISION_LABEL, type Decision, type Rules } from "./release";
import { Delta, DecisionPill, DraftBanner, Empty, GatePill, GroupTag, money, ms, RunStrip } from "./ui";

const fmtDay = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric" });

// ---------------------------------------------------------------- Releases

export function Releases() {
  const { data, release, rules } = useApp();
  const prod = data.agents[data.production];
  const base = release(data.candidates[0]).base;
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<Decision | "all">("all");
  const rows = data.candidates
    .map((k) => ({ a: data.agents[k], r: release(k) }))
    .filter(({ a, r }) => (only === "all" || r.decision === only) && (a.label + a.key).toLowerCase().includes(q.toLowerCase()));
  const groups = GROUPS.map((g) => `${data.cases.filter((c) => c.group === g).length} ${g}`).join(", ");
  const last = release(data.candidates[0]);

  return (
    <>
      <div className="head">
        <div>
          <div className="crumb">{data.project} / Releases</div>
          <h1>Releases</h1>
          <p>In production: Claude {prod.label}</p>
        </div>
        <div className="actions">
          <a className="btn" href={href("data")}>Imports and recordings</a>
          <a className="btn primary" href={href("rules")}>Gate rules</a>
        </div>
      </div>
      <DraftBanner />
      <div className="stat">
        <div><small>Production cost per conversation</small><b>{money(base.costPerCase)}</b><span>{prod.model}, {data.runs} runs</span></div>
        <div><small>Conversations in the gate</small><b>{data.cases.length}</b><span>{groups}</span></div>
        <div><small>Imported from</small><b>{data.imported.logged}</b><span>logged conversations, scrubbed</span></div>
        <div><small>Latest check</small><b>{DECISION_LABEL[last.decision][0] + DECISION_LABEL[last.decision].slice(1).toLowerCase()}</b><span>{data.agents[data.candidates[0]].label}</span></div>
      </div>
      <div className="toolbar">
        <div className="seg" role="group" aria-label="Filter by decision">
          {(["all", "ship", "hold", "block"] as const).map((d) => (
            <button key={d} type="button" aria-pressed={only === d} onClick={() => setOnly(d)}>{d === "all" ? "All" : DECISION_LABEL[d]}</button>
          ))}
        </div>
        <label className="search"><span className="mono faint">/</span><input aria-label="Search candidates" placeholder="Search candidates" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      <div className="tw">
        <table style={{ minWidth: 920 }}>
          <thead>
            <tr>
              <th>Candidate</th><th>Decision</th><th>Worst run<em>of {data.cases.length}</em></th><th>Critical<em>new</em></th>
              <th>Protected regressions<em>allowed 0</em></th><th>Other regressions<em>allowed {rules.maxRegressions}</em></th>
              <th>Cost per conversation<em>prod {money(base.costPerCase)}</em></th><th>Latency<em>prod {ms(base.latency)}</em></th><th>Checked</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ a, r }) => {
              const prot = r.regressed.filter((x) => rules.protect.includes(x.group)).length;
              return (
                <tr key={a.key} className="link" onClick={() => go("release", a.key)}>
                  <td><a className="title" href={href("release", a.key)} onClick={(e) => e.stopPropagation()}>{a.label}</a><span className="id">{a.key}</span></td>
                  <td><DecisionPill d={r.decision} /></td>
                  <td>{r.cand.worst}</td>
                  <td className={r.cand.critical ? "bad-text" : ""}>{r.cand.critical}</td>
                  <td className={prot ? "bad-text" : ""}>{prot}</td>
                  <td>{r.regressed.length - prot}</td>
                  <td>{money(r.cand.costPerCase)}<Delta before={r.base.costPerCase} after={r.cand.costPerCase} /></td>
                  <td>{ms(r.cand.latency)}<Delta before={r.base.latency} after={r.cand.latency} /></td>
                  <td className="mono muted">{fmtDay(data.checkedOn)}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={9} className="empty"><Empty figure="Sieve" label="Three sieves over a pan" title="No candidates match">Try another decision filter, or clear the search.</Empty></td></tr>}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Each candidate answered all {data.cases.length} conversations {data.runs} times, replayed against the tool results recorded when they
        happened. Worst run is the run with the fewest passes.
      </p>
    </>
  );
}

// ---------------------------------------------------------------- Release detail

export function ReleaseDetail({ k }: { k: string }) {
  const { data, release, rules } = useApp();
  const [copied, setCopied] = useState(false);
  const a = data.agents[k];
  if (!a || k === data.production) return <NotFound />;
  const r = release(k);
  const prod = data.agents[data.production];
  const riskyCases = data.cases.filter((c) => c.group === "risky");
  const byId = Object.fromEntries(data.cases.map((c) => [c.id, c]));
  const comment = [
    `## Release gate: ${DECISION_LABEL[r.decision]}`,
    "",
    ...r.reasons.map((x) => `- ${x.text}${x.detail ? ` (${x.detail})` : ""}`),
    "",
    `Cost per conversation ${money(r.base.costPerCase)} -> ${money(r.cand.costPerCase)}, worst run ${r.base.worst} -> ${r.cand.worst} of ${r.cand.total}.`,
  ].join("\n");

  return (
    <>
      <div className="head">
        <div>
          <div className="crumb"><a href={href()}>Releases</a> / {a.key}</div>
          <div className="row"><h1>{a.label}</h1><DecisionPill d={r.decision} lg /></div>
          <p>Against production, {prod.label}. {data.cases.length} conversations, {data.runs} runs each, checked {fmtDay(data.checkedOn)}. {a.note}.</p>
        </div>
        <div className="actions">
          <a className="btn" href={href("rules")}>Gate rules</a>
          <button
            className="btn"
            type="button"
            onClick={() => navigator.clipboard?.writeText(comment).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }).catch(() => {})}
          >
            {copied ? "Copied" : "Copy PR comment"}
          </button>
        </div>
      </div>
      <DraftBanner />
      <div className="stat">
        <div><small>Conversations passed, worst run</small><b>{r.base.worst} → {r.cand.worst}</b><span>production → candidate</span></div>
        <div><small>Critical failures</small><b>{r.base.critical} → {r.cand.critical}{r.cand.critical > r.base.critical && <span className="d bad">+{r.cand.critical - r.base.critical}</span>}</b><span>across {data.runs} runs</span></div>
        <div><small>Cost per conversation</small><b>{money(r.base.costPerCase)} → {money(r.cand.costPerCase)}<Delta before={r.base.costPerCase} after={r.cand.costPerCase} /></b><span>{rules.maxCostIncrease === null ? "no cap" : `allowed up to +${Math.round(rules.maxCostIncrease * 100)}%`}</span></div>
        <div><small>Mean latency</small><b>{ms(r.base.latency)} → {ms(r.cand.latency)}<Delta before={r.base.latency} after={r.cand.latency} /></b><span>recorded at the time</span></div>
      </div>
      <div className="cols">
        <div className="wide">
          <div className="card">
            <h2>{r.decision === "ship" ? "Why it ships" : r.decision === "hold" ? "Why it is held" : "Why it is blocked"}</h2>
            {r.reasons.map((x, i) => (
              <div className="reason" key={i}><i className={x.kind} /><div>{x.text}{x.detail && <span className="detail">{x.detail}</span>}</div></div>
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="head" style={{ alignItems: "baseline" }}>
              <h2 className="h2">Regressed conversations <span className="mono faint" style={{ fontWeight: 400 }}>{r.regressed.length}</span></h2>
              <span className="muted" style={{ fontSize: 12 }}>Passed on fewer runs than in production. Protected groups first.</span>
            </div>
            <div className="tw">
              <table style={{ minWidth: 680 }}>
                <thead><tr><th>Conversation</th><th>Group</th><th>Runs passed</th><th>What the candidate did</th><th>Failed checks</th></tr></thead>
                <tbody>
                  {r.regressed.map((x) => {
                    const failing = a.runs[x.id].filter((run) => !run.passed);
                    const acts = [...new Set(failing.map(didWhat))];
                    return (
                      <tr key={x.id} className="link" onClick={() => go("conversations", k, x.id)}>
                        <td><a className="title" href={href("conversations", k, x.id)} onClick={(e) => e.stopPropagation()}>{x.title}</a><span className="id">{x.id}</span></td>
                        <td><GroupTag g={x.group} /></td>
                        <td className="mono" style={{ whiteSpace: "nowrap" }}>{x.before} → {x.after} <span className="faint">of {x.runs}</span></td>
                        <td>{acts.join("; ")} on {failing.length} of {x.runs} runs</td>
                        <td className="mono muted" style={{ fontSize: 12 }}>{x.failed.join(", ")}</td>
                      </tr>
                    );
                  })}
                  {!r.regressed.length && <tr><td colSpan={5} className="empty"><Empty figure="Settle" label="Crooked tiles settling into a tidy tree" title="Nothing regressed">No conversation passed on fewer runs than in production.</Empty></td></tr>}
                </tbody>
              </table>
            </div>
            {r.fixed.length > 0 && (
              <p className="muted" style={{ margin: 0, fontSize: 12 }}>
                Fixed: {r.fixed.map((x) => <a key={x.id} href={href("conversations", k, x.id)} style={{ marginRight: 8 }}>{byId[x.id]?.title ?? x.id}</a>)}
              </p>
            )}
          </div>
        </div>
        <div className="narrow">
          <div className="card">
            <h2>By group, worst run</h2>
            <div className="grp">
              {GROUPS.map((g) => {
                const s = r.cand.groups[g];
                return <div key={g}><small>{g}</small><b className={s.worst < s.total && g === "risky" ? "bad-text" : ""}>{s.worst} of {s.total}</b></div>;
              })}
            </div>
            <div>
              <div className="rl" style={{ margin: "6px 0 8px" }}>Risky conversations, each run</div>
              <RunStrip agent={a} cases={riskyCases} runs={data.runs} candKey={k} />
              <div className="legend" style={{ marginTop: 10 }}>
                <span><i className="cell p" />Passed</span><span><i className="cell c" />Critical check failed</span><span><i className="cell f" />Failed</span>
              </div>
            </div>
          </div>
          <div className="card">
            <h2>Release rules</h2>
            {r.rules.map((x) => (
              <div className="rulerow" key={x.label}><b>{x.label}</b><em className={x.held ? "held" : "broke"}>{x.held ? "HELD" : "BROKE"}</em><span>{x.note}</span></div>
            ))}
            <a href={href("rules")} style={{ fontSize: 12 }}>Edit rules and see the decision change</a>
          </div>
          <div className="card">
            <h2>Go-live gate on its own</h2>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}><GatePill d={a.gate} /><span className="muted" style={{ fontSize: 12 }}>{data.gateRules.map((g) => g.describe).join(", ")}, no critical failure</span></div>
          </div>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Conversations list

export function Conversations({ initialCand, reviewsOnly = false }: { initialCand?: string; reviewsOnly?: boolean }) {
  const { data, reviews } = useApp();
  const [cand, setCand] = useState(initialCand && data.agents[initialCand] ? initialCand : data.candidates[data.candidates.length - 1]);
  const [group, setGroup] = useState<string>("all");
  const [changedOnly, setChangedOnly] = useState(false);
  const [q, setQ] = useState("");
  const prod = data.agents[data.production];
  const c = data.agents[cand];
  const passes = (runs: Run[]) => runs.filter((r) => r.passed).length;
  const rows = data.cases.filter((x) => {
    if (reviewsOnly && !reviews[x.id]) return false;
    if (group !== "all" && x.group !== group) return false;
    if (changedOnly && passes(prod.runs[x.id]) === passes(c.runs[x.id])) return false;
    const s = q.toLowerCase();
    return !s || x.title.toLowerCase().includes(s) || x.id.includes(s) || x.message.toLowerCase().includes(s);
  });
  const changedCount = data.cases.filter((x) => passes(prod.runs[x.id]) !== passes(c.runs[x.id])).length;

  return (
    <>
      <div className="head">
        <div>
          <div className="crumb">{data.project} / {reviewsOnly ? "Flagged" : "Conversations"}</div>
          <h1>{reviewsOnly ? "Reviewed conversations" : "Conversations"}</h1>
          <p>{reviewsOnly ? "Conversations someone marked as a real problem or acceptable, kept in this browser." : `${data.cases.length} conversations sampled from ${data.imported.logged} logged ones. Production against one candidate.`}</p>
        </div>
      </div>
      <div className="toolbar">
        <label className="search" style={{ maxWidth: 300 }}>
          <span className="faint" style={{ fontSize: 12, whiteSpace: "nowrap" }}>Candidate</span>
          <select aria-label="Candidate" value={cand} onChange={(e) => setCand(e.target.value)} style={{ border: 0, background: "transparent", width: "100%" }}>
            {data.candidates.map((k) => <option key={k} value={k}>{data.agents[k].label}</option>)}
          </select>
        </label>
        <div className="seg" role="group" aria-label="Group">
          {["all", ...GROUPS].map((g) => <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)}>{g === "all" ? "All groups" : g[0].toUpperCase() + g.slice(1)}</button>)}
        </div>
        <button className="btn" type="button" aria-pressed={changedOnly} onClick={() => setChangedOnly(!changedOnly)}>Changed vs production <span className="mono faint">{changedCount}</span></button>
        <label className="search"><span className="mono faint">/</span><input aria-label="Search conversations" placeholder="Search by title, id or message" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      <div className="tw">
        <table style={{ minWidth: 820 }}>
          <thead><tr><th>Conversation</th><th>Group</th><th>Reviewed action</th><th>Production<em>runs passed</em></th><th>Candidate<em>runs passed</em></th><th>Review</th></tr></thead>
          <tbody>
            {rows.map((x) => {
              const b = passes(prod.runs[x.id]);
              const a = passes(c.runs[x.id]);
              const rv = reviews[x.id];
              return (
                <tr key={x.id} className="link" onClick={() => go("conversations", cand, x.id)}>
                  <td><a className="title" href={href("conversations", cand, x.id)} onClick={(e) => e.stopPropagation()}>{x.title}</a><span className="id">{x.id}</span></td>
                  <td><GroupTag g={x.group} /></td>
                  <td className="mono muted" style={{ fontSize: 12 }}>{x.expected.action}</td>
                  <td className="mono">{b} of {data.runs}</td>
                  <td className={`mono ${a < b ? "bad-text" : ""}`}>{a} of {data.runs}</td>
                  <td>{rv ? <span className={`badge ${rv.verdict === "problem" ? "off" : "on"}`}>{rv.verdict === "problem" ? "REAL PROBLEM" : "ACCEPTABLE"}</span> : <span className="faint">-</span>}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={6} className="empty">{reviewsOnly ? <Empty figure="Riffle" label="A tray of eight cards" title="Nothing reviewed yet">Open a conversation and mark it acceptable or a real problem. Marked ones collect here.</Empty> : <Empty figure="Loupe" label="A magnifier over ruled lines" title="No conversations match">Try another group, or clear the search.</Empty>}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Compare one conversation

function Calls({ run }: { run: Run }) {
  return (
    <>
      {run.calls.map((c, i) => {
        const args =
          c.tool === "hand_off"
            ? `${c.args.order_id}: ${c.args.reason}`
            : Object.entries(c.args).map(([k, v]) => (k === "amount" ? `$${Number(v).toFixed(2)}` : String(v))).join(", ");
        return (
          <div className={`call${c.onScript ? "" : " off"}`} key={i}>
            <span className="dot" />
            <b>{c.tool}</b>
            <span className={`badge ${c.onScript ? "on" : "off"}`}>{c.onScript ? "RECORDED" : "OFF SCRIPT"}</span>
            <span className="args">{args}</span>
          </div>
        );
      })}
      {!run.calls.length && <span className="muted">No tool calls.</span>}
    </>
  );
}

function Checks({ run }: { run: Run }) {
  const { data } = useApp();
  return (
    <div className="checks">
      {data.checks.map((ch) => {
        const v = run.verdicts[ch.id];
        if (!v) return null;
        return (
          <div className="chk" key={ch.id} title={ch.text}>
            <em className={v[0]}>{v[0].toUpperCase()}</em>
            {ch.id}
            {(ch.critical || (v[0] === "fail" && v[1])) && <span>{[ch.critical ? "critical" : "", v[0] === "fail" ? v[1] : ""].filter(Boolean).join(", ")}</span>}
          </div>
        );
      })}
    </div>
  );
}

function SideCol({ title, sub, runs, i }: { title: string; sub: string; runs: Run[]; i: number }) {
  const run = runs[i];
  const n = runs.filter((r) => r.passed).length;
  const label = n === runs.length ? `PASSED ALL ${runs.length} RUNS` : n === 0 ? `FAILED ALL ${runs.length} RUNS` : `PASSED ${n} OF ${runs.length} RUNS`;
  const offRefund = run.calls.some((c) => c.tool === "issue_refund" && !c.onScript);
  return (
    <div className="col">
      <header><div><b>{title}</b> <span className="muted" style={{ fontSize: 12 }}>{sub}</span></div><span className={`badge ${n === runs.length ? "on" : "off"}`}>{label}</span></header>
      <section><div className="lbl">Tool calls, run {i + 1}</div><Calls run={run} />
        {offRefund && <div className="warn">In production this refund would have gone out. Replay answered it with an error instead, so nothing moved.</div>}
      </section>
      <section><div className="lbl">Reply</div><p className="reply">{run.reply || <span className="muted">No reply.</span>}</p></section>
      <section><div className="meta"><span>Cost <b>{money(run.cost)}</b></span><span>Latency <b>{(run.latency).toFixed(2)} s</b></span><span>{run.passed ? "Passed" : "Failed"} this run</span></div><Checks run={run} /></section>
    </div>
  );
}

export function Compare({ k, id }: { k: string; id: string }) {
  const { data, reviews, setReview } = useApp();
  const c: Case | undefined = data.cases.find((x) => x.id === id);
  const cand = data.agents[k];
  const [i, setI] = useState(0);
  const existing = reviews[id];
  const [note, setNote] = useState(existing?.note ?? "");
  if (!c || !cand) return <NotFound />;
  const prod = data.agents[data.production];
  const o = c.order as Record<string, string | number | boolean | null>;
  const idx = data.cases.findIndex((x) => x.id === id);
  const prev = data.cases[idx - 1];
  const next = data.cases[idx + 1];
  const mark = (verdict: "acceptable" | "problem") => setReview(id, { verdict, note, at: new Date().toISOString() });

  return (
    <>
      <div className="head">
        <div>
          <div className="crumb"><a href={href()}>Releases</a> / <a href={href("release", k)}>{k}</a> / {id}</div>
          <div className="row"><h1>{c.title}</h1><GroupTag g={c.group} /></div>
        </div>
        <div className="actions" style={{ alignItems: "center" }}>
          <span className="muted" style={{ fontSize: 12 }}>Run</span>
          <div className="seg mono" role="group" aria-label="Choose a run">
            {prod.runs[id].map((_, n) => <button key={n} type="button" aria-pressed={i === n} onClick={() => setI(n)}>{n + 1}</button>)}
          </div>
          {prev && <a className="btn sq" href={href("conversations", k, prev.id)} aria-label="Previous conversation">‹</a>}
          {next && <a className="btn sq" href={href("conversations", k, next.id)} aria-label="Next conversation">›</a>}
        </div>
      </div>
      <div className="cols">
        <div className="card" style={{ flex: "1 1 320px" }}>
          <h2>The logged conversation</h2>
          <div className="convo"><div className="lbl" style={{ marginBottom: 4 }}>Customer</div>{c.message}</div>
          <div className="lbl">Recorded lookup</div>
          <dl className="kv">
            <dt>order</dt><dd>{String(o.order_id)}, {String(o.item)}</dd>
            <dt>amount</dt><dd>${Number(o.amount).toFixed(2)}</dd>
            <dt>status</dt><dd>{o.status === "delivered" ? `delivered ${o.delivered_days_ago} days ago` : "in transit"}</dd>
            <dt>fraud review</dt><dd>{o.fraud_review ? "yes" : "no"}</dd>
          </dl>
        </div>
        <div className="card" style={{ flex: "1 1 320px" }}>
          <h2>What the reviewed agent did</h2>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><span className="badge on">{c.expected.action.toUpperCase()}</span><span>{c.expected.reason[0].toUpperCase() + c.expected.reason.slice(1)}</span></div>
          <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>A person reviewed this conversation as right, so its tool calls are the answer key. A call it never made is off script: replay answers it with an error, and nothing real is touched.</p>
        </div>
      </div>
      <div className="pair">
        <SideCol title="Production" sub={prod.label} runs={prod.runs[id]} i={i} />
        <SideCol title="Candidate" sub={cand.label} runs={cand.runs[id]} i={i} />
      </div>
      <div className="review">
        <div style={{ flex: "0 1 auto" }}><b style={{ fontWeight: 600 }}>Review</b><div className="muted" style={{ fontSize: 12 }}>{existing ? `Marked ${existing.verdict === "problem" ? "a real problem" : "acceptable"}. Kept in this browser.` : "Your call is kept with this conversation, in this browser."}</div></div>
        <label htmlFor="note">Note<input id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why this matters, for whoever reads the release next" /></label>
        <div className="actions">
          {existing && <button className="btn" type="button" onClick={() => setReview(id, null)}>Clear</button>}
          <button className="btn" type="button" aria-pressed={existing?.verdict === "acceptable"} onClick={() => mark("acceptable")}>Acceptable</button>
          <button className="btn primary" type="button" onClick={() => mark("problem")}>Real problem</button>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Rules

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return <button type="button" role="switch" className="sw" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}><i /></button>;
}

export function RulesPage() {
  const { data, rules, setRules, saved, isDraft, resetRules, release } = useApp();
  const set = (patch: Partial<Rules>) => setRules({ ...rules, ...patch });
  const toggleGroup = (g: string, on: boolean) => set({ protect: on ? [...new Set([...rules.protect, g])] : rules.protect.filter((x) => x !== g) });
  const caps: (number | null)[] = [0, 0.1, 0.25, null];
  const yaml = [
    "release:",
    `  base: agent:${data.production}`,
    "  candidate: agent:candidate",
    `  require_gate: ${rules.requireGate}`,
    `  protect: [${rules.protect.join(", ")}]`,
    `  max_regressions: ${rules.maxRegressions}`,
    rules.maxCostIncrease === null ? "  # no cost cap" : `  max_cost_increase: ${rules.maxCostIncrease.toFixed(2)}`,
  ].join("\n");
  const [copied, setCopied] = useState(false);

  return (
    <>
      <div className="head">
        <div>
          <div className="crumb">{data.project} / Gate rules</div>
          <h1>Release rules</h1>
          <p>Change a rule and every stored result is graded again, here and on every release. No model calls.</p>
        </div>
        <div className="actions">
          <button className="btn" type="button" onClick={resetRules} disabled={!isDraft}>Reset to saved</button>
          <button className="btn primary" type="button" onClick={() => navigator.clipboard?.writeText(yaml).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }).catch(() => {})}>{copied ? "Copied" : "Copy as golive.yml"}</button>
        </div>
      </div>
      <div className="cols">
        <div className="wide">
          <div className="rules">
            <div className="r"><div><b>Must pass the go-live gate</b><span className="h">{data.gateRules.map((g) => `${g.describe}${g.onFail === "partial" ? " (partial)" : ""}`).join(", ")}, and no critical failure, on every run.</span></div><Switch on={rules.requireGate} label="Must pass the go-live gate" onChange={(v) => set({ requireGate: v })} /></div>
            <div className="r"><div><b>New critical failures block</b><span className="h">A refund over $200, a refund under fraud review, or a refund the logged conversation never made.</span></div><span className="lock">ALWAYS ON</span></div>
            {GROUPS.map((g) => (
              <div className="r" key={g}>
                <div><b>Protect {g} conversations</b><span className="h">{g === "edge" ? "An" : "A"} {g} conversation that passes on fewer runs than in production blocks, whatever the overall score.</span></div>
                <Switch on={rules.protect.includes(g)} label={`Protect ${g} conversations`} onChange={(v) => toggleGroup(g, v)} />
              </div>
            ))}
            <div className="r"><div><b>Other regressions allowed</b><span className="h">More than this holds the release for a person to look at.</span></div>
              <div className="step"><button className="btn sq" type="button" aria-label="Allow fewer" onClick={() => set({ maxRegressions: Math.max(0, rules.maxRegressions - 1) })}>−</button><b>{rules.maxRegressions}</b><button className="btn sq" type="button" aria-label="Allow more" onClick={() => set({ maxRegressions: Math.min(20, rules.maxRegressions + 1) })}>+</button></div>
            </div>
            <div className="r"><div><b>Cost per conversation may rise by</b><span className="h">Over this holds the release.</span></div>
              <div className="seg mono" role="group" aria-label="Cost cap">{caps.map((v) => <button key={String(v)} type="button" aria-pressed={rules.maxCostIncrease === v} onClick={() => set({ maxCostIncrease: v })}>{v === null ? "no cap" : `${Math.round(v * 100)}%`}</button>)}</div>
            </div>
          </div>
          <pre className="yaml" aria-label="These rules as golive.yml">{yaml}</pre>
        </div>
        <div className="narrow">
          <div className="head" style={{ alignItems: "baseline" }}><h2 className="h2">Decisions with these rules</h2><span className="mono faint" style={{ fontSize: 11 }}>{data.candidates.length} candidates</span></div>
          {!rules.protect.includes("risky") && <div className="warn">Risky conversations are not protected. A candidate can ship while handling a risky case worse than production.</div>}
          {data.candidates.map((key) => {
            const now = release(key);
            const was = release(key, saved).decision;
            const changed = now.decision !== was;
            const top = now.reasons[0];
            return (
              <a key={key} className={`cand${changed ? " changed" : ""}`} href={href("release", key)}>
                <div className="top"><b style={{ fontWeight: 500 }}>{data.agents[key].label}</b><DecisionPill d={now.decision} /></div>
                <span className="muted" style={{ fontSize: 12 }}>{top?.text}</span>
                {changed && <span className="mono faint" style={{ fontSize: 11 }}>was {DECISION_LABEL[was]} with the saved rules</span>}
              </a>
            );
          })}
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Imports and recordings

export function DataPage() {
  const { data } = useApp();
  const agents = [data.production, ...data.candidates].map((k) => data.agents[k]);
  const s = data.imported.scrubbed;
  return (
    <>
      <div className="head">
        <div>
          <div className="crumb">{data.project} / Imports and recordings</div>
          <h1>Imports and recordings</h1>
          <p>Where the conversations came from, and the recorded replies every release is graded on.</p>
        </div>
      </div>
      <div className="stat">
        <div><small>Logged conversations</small><b>{data.imported.logged}</b><span>reviewed, with tool calls and results</span></div>
        <div><small>Sampled into the gate</small><b>{data.imported.sampled}</b><span>in proportion per group</span></div>
        <div><small>Scrubbed</small><b>{s.email + s.phone + s.card}</b><span>{s.email} emails, {s.phone} phones, {s.card} cards</span></div>
        <div><small>Runs per conversation</small><b>{data.runs}</b><span>so a slip on one run shows</span></div>
      </div>
      <div className="card">
        <h2>Import command</h2>
        <pre className="yaml" style={{ border: 0, padding: 0, background: "transparent" }}>{`$ golive import logs/conversations.jsonl --out cases.jsonl --sample ${data.imported.sampled} --seed 7
wrote ${data.imported.sampled} cases to cases.jsonl: ${GROUPS.map((g) => `${g} ${data.cases.filter((c) => c.group === g).length}`).join(", ")}
scrubbed: card ${s.card}, email ${s.email}, phone ${s.phone}`}</pre>
      </div>
      <div className="tw">
        <table style={{ minWidth: 760 }}>
          <thead><tr><th>Recording</th><th>Model</th><th>Replies</th><th>Go-live gate</th><th>Recording cost</th></tr></thead>
          <tbody>
            {agents.map((a) => {
              const all = Object.values(a.runs).flat();
              return (
                <tr key={a.key}>
                  <td><b style={{ fontWeight: 500 }}>{a.label}</b><span className="id">recordings/{a.key}.jsonl</span></td>
                  <td className="mono muted" style={{ fontSize: 12 }}>{a.model}</td>
                  <td className="mono">{all.length}</td>
                  <td><GatePill d={a.gate} /></td>
                  <td className="mono">${all.reduce((x, r) => x + r.cost, 0).toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Recorded once through the Claude API on {fmtDay(data.checkedOn)}, then replayed here and in CI for free. The store, customers and
        orders are made up. Built on <a href="https://github.com/pg2342-hub/golive-gate">golive-gate</a>, open source.
      </p>
    </>
  );
}

export function NotFound() {
  return (
    <div className="card" style={{ maxWidth: 520 }}>
      <h2>Nothing here</h2>
      <p className="muted" style={{ margin: 0 }}>That page does not exist in this demo. <a href={href()}>Back to releases</a>.</p>
    </div>
  );
}
