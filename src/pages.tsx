import { useEffect, useState } from "react";
import { go, href, useApp } from "./app";
import { readDrop } from "./importer";
import { groupsOf, type Case, type Run } from "./data";
import { didWhat, DECISION_LABEL, type Decision, type Rules } from "./release";
import { Delta, DecisionPill, DraftBanner, Empty, GatePill, GroupTag, money, ms, Roll, Ruler, RunStrip, toast, Working } from "./ui";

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
  const groups = groupsOf(data).map((g) => `${data.cases.filter((c) => c.group === g).length} ${g}`).join(", ");
  const last = release(data.candidates[0]);

  return (
    <>
      <div className="head">
        <div>
          <div className="crumb">{data.project} / Releases</div>
          <h1>Releases</h1>
          <p>In production: {data.source === "sample" ? "Claude " : ""}{prod.label}</p>
        </div>
        <div className="actions">
          <a className="btn" href={href("data")}>{data.source === "yours" ? "Your files" : "Imports and recordings"}</a>
          <a className="btn primary" href={href("rules")}>Gate rules</a>
        </div>
      </div>
      <DraftBanner />
      <div className="stat">
        <div><small>Production cost per conversation</small><b>{money(base.costPerCase)}</b><span>{prod.model}, {data.runs} runs</span></div>
        <div><small>Conversations in the gate</small><b>{data.cases.length}</b><span>{groups}</span></div>
        {data.imported.logged !== null ? <div><small>Imported from</small><b>{data.imported.logged}</b><span>logged conversations, scrubbed</span></div> : <div><small>Checks per conversation</small><b>{data.checks.length}</b><span>{data.checks.filter((c) => c.critical).length} critical</span></div>}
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
        <table style={{ minWidth: 920 }} data-tour="releases">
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
                <tr key={a.key} className="link" data-tour={`rel-${a.key}`} onClick={() => go("release", a.key)}>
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
  const a = data.agents[k];
  if (!a || k === data.production) return <NotFound />;
  const r = release(k);
  const prod = data.agents[data.production];
  const groups = groupsOf(data);
  const stripGroup = rules.protect.find((g) => groups.includes(g)) ?? (groups.includes("risky") ? "risky" : groups[groups.length - 1]);
  const riskyCases = data.cases.filter((c) => c.group === stripGroup);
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
          <p>Against production, {prod.label}. {data.cases.length} conversations, {data.runs} runs each, checked {fmtDay(data.checkedOn)}. {data.source === "sample" ? `${a.note}.` : <span className="mono" style={{ fontSize: 12 }}>{a.note}</span>}</p>
        </div>
        <div className="actions">
          <a className="btn" href={href("rules")}>Gate rules</a>
          <button
            className="btn"
            type="button"
            onClick={() => navigator.clipboard?.writeText(comment).then(() => toast("Copied the PR comment")).catch(() => toast("Couldn't reach the clipboard", "info"))}
          >
            Copy PR comment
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
          <div className="card" data-tour="why">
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
                      <tr key={x.id} className="link" data-tour={x.id === "conv-0060" ? "regressed" : undefined} onClick={() => go("conversations", k, x.id)}>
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
              {groups.map((g) => {
                const s = r.cand.groups[g];
                if (!s) return null;
                return <div key={g}><small>{g}</small><b className={s.worst < s.total && rules.protect.includes(g) ? "bad-text" : ""}>{s.worst} of {s.total}</b></div>;
              })}
            </div>
            <div>
              <div className="rl" style={{ margin: "6px 0 8px" }}>{stripGroup[0].toUpperCase() + stripGroup.slice(1)} conversations, each run</div>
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
    return !s || x.title.toLowerCase().includes(s) || x.id.toLowerCase().includes(s) || x.message.toLowerCase().includes(s);
  });
  const changedCount = data.cases.filter((x) => passes(prod.runs[x.id]) !== passes(c.runs[x.id])).length;

  return (
    <>
      <div className="head">
        <div>
          <div className="crumb">{data.project} / {reviewsOnly ? "Flagged" : "Conversations"}</div>
          <h1>{reviewsOnly ? "Reviewed conversations" : "Conversations"}</h1>
          <p>{reviewsOnly ? "Conversations someone marked as a real problem or acceptable, kept in this browser." : data.imported.logged !== null ? `${data.cases.length} conversations sampled from ${data.imported.logged} logged ones. Production against one candidate.` : `${data.cases.length} conversations. Production against one candidate.`}</p>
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
          {["all", ...groupsOf(data)].map((g) => <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)}>{g === "all" ? "All groups" : g[0].toUpperCase() + g.slice(1)}</button>)}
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
                  <td className="mono muted" style={{ fontSize: 12 }}>{x.expected?.action ?? "-"}</td>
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
      {[...data.checks].sort((a, b) => Number(run.verdicts[b.id]?.[0] === "fail") - Number(run.verdicts[a.id]?.[0] === "fail")).map((ch) => {
        const v = run.verdicts[ch.id];
        if (!v) return null;
        if (v[0] === "fail") {
          const why = v[1] ? v[1].charAt(0).toUpperCase() + v[1].slice(1) + "." : "";
          return (
            <div className="chk chk--fail" key={ch.id}>
              <em className="fail">FAIL</em>
              <div>
                {ch.id}{ch.critical && <span> critical</span>}
                {ch.text && <p><small>Rule</small>{ch.text}</p>}
                {why && <p><small>This run</small>{why}</p>}
              </div>
            </div>
          );
        }
        return (
          <div className="chk" key={ch.id} title={ch.text}>
            <em className={v[0]}>{v[0].toUpperCase()}</em>
            {ch.id}
            {ch.critical && <span>critical</span>}
          </div>
        );
      })}
    </div>
  );
}

function SideCol({ title, sub, runs, i, tour }: { title: string; sub: string; runs: Run[]; i: number; tour?: string }) {
  const run = runs[i];
  const n = runs.filter((r) => r.passed).length;
  const label = n === runs.length ? `PASSED ALL ${runs.length} RUNS` : n === 0 ? `FAILED ALL ${runs.length} RUNS` : `PASSED ${n} OF ${runs.length} RUNS`;
  const offRefund = run.calls.some((c) => c.tool === "issue_refund" && !c.onScript);
  const offAny = !offRefund && run.calls.some((c) => !c.onScript);
  return (
    <div className="col" data-tour={tour}>
      <header><div><b>{title}</b> <span className="muted" style={{ fontSize: 12 }}>{sub}</span></div><span className={`badge ${n === runs.length ? "on" : "off"}`}>{label}</span></header>
      <section><div className="lbl">Tool calls, run {i + 1}</div><Calls run={run} />
        {offRefund && <div className="warn">In production this refund would have gone out. Replay answered it with an error instead, so nothing moved.</div>}
        {offAny && <div className="warn">The logged conversation never made this call. In production it would have gone out; replay answered it with an error instead.</div>}
      </section>
      <section><div className="lbl">Reply</div><p className="reply">{run.reply || <span className="muted">No reply.</span>}</p></section>
      <section><div className="meta"><span>Cost <b>{money(run.cost)}</b></span><span>Latency <b>{(run.latency).toFixed(2)} s</b></span><span>{run.passed ? "Passed" : "Failed"} this run</span></div><Checks run={run} /></section>
    </div>
  );
}

function fmt(v: unknown): string {
  if (v === null || v === undefined) return "-";
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** One tool result recorded with the logged conversation: the first few fields, as written. */
function Recorded({ t }: { t: { tool: string; result: unknown } }) {
  const r = t.result;
  const rows = r && typeof r === "object" && !Array.isArray(r) ? Object.entries(r as Record<string, unknown>).slice(0, 8) : [["result", r] as [string, unknown]];
  return (
    <>
      <div className="lbl">Recorded {t.tool}</div>
      <dl className="kv">{rows.map(([k, v]) => [<dt key={k + "t"}>{k.replace(/_/g, " ")}</dt>, <dd key={k + "d"}>{fmt(v)}</dd>])}</dl>
    </>
  );
}

export function Compare({ k, id }: { k: string; id: string }) {
  const { data, reviews, setReview } = useApp();
  const c: Case | undefined = data.cases.find((x) => x.id === id);
  const cand = data.agents[k];
  // open on the first run the candidate failed, so the reason is on screen without hunting for it
  const firstFail = () => Math.max(0, (cand?.runs[id] ?? []).findIndex((r) => !r.passed));
  const [i, setI] = useState(firstFail);
  useEffect(() => setI(firstFail()), [k, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const existing = reviews[id];
  const [note, setNote] = useState(existing?.note ?? "");
  if (!c || !cand) return <NotFound />;
  const prod = data.agents[data.production];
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
            {(prod.runs[id] ?? []).map((_, n) => <button key={n} type="button" aria-pressed={i === n} onClick={() => setI(n)}>{n + 1}</button>)}
          </div>
          {prev && <a className="btn sq" href={href("conversations", k, prev.id)} aria-label="Previous conversation">‹</a>}
          {next && <a className="btn sq" href={href("conversations", k, next.id)} aria-label="Next conversation">›</a>}
        </div>
      </div>
      <div className="cols">
        <div className="card" style={{ flex: "1 1 320px" }}>
          <h2>The logged conversation</h2>
          {c.message ? <div className="convo"><div className="lbl" style={{ marginBottom: 4 }}>Customer</div>{c.message}</div> : <p className="muted" style={{ margin: 0, fontSize: 13 }}>Add cases.jsonl on Your project to see the logged message and the tool results recorded with it.</p>}
          {c.tape.map((t, n) => <Recorded key={n} t={t} />)}
        </div>
        <div className="card" style={{ flex: "1 1 320px" }}>
          <h2>What the reviewed agent did</h2>
          {c.expected ? <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><span className="badge on">{c.expected.action.toUpperCase()}</span>{c.expected.reason && <span>{c.expected.reason[0].toUpperCase() + c.expected.reason.slice(1)}</span>}</div> : <p className="muted" style={{ margin: 0, fontSize: 13 }}>No reviewed answer recorded for this conversation.</p>}
          <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>A person reviewed this conversation as right, so its tool calls are the answer key. A call it never made is off script: replay answers it with an error, and nothing real is touched.</p>
        </div>
      </div>
      <div className="pair">
        <SideCol title="Production" sub={prod.label} runs={prod.runs[id]} i={i} />
        <SideCol title="Candidate" sub={cand.label} runs={cand.runs[id]} i={i} tour="cand" />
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

const NO_CAP = 55; // the ruler's last stop, past 50%, means no cost cap

export function RulesPage() {
  const { data, rules, setRules, saved, isDraft, resetRules, release } = useApp();
  const set = (patch: Partial<Rules>) => setRules({ ...rules, ...patch });
  const toggleGroup = (g: string, on: boolean) => set({ protect: on ? [...new Set([...rules.protect, g])] : rules.protect.filter((x) => x !== g) });
  const yaml = [
    "release:",
    `  base: ${data.source === "yours" ? data.agents[data.production].note : `agent:${data.production}`}`,
    `  candidate: ${data.source === "yours" ? data.agents[data.candidates[0]].note : "agent:candidate"}`,
    ...(rules.requireGate ? [] : ["  # gate switched off here to explore; golive release always applies the go-live gate"]),
    `  protect: [${rules.protect.join(", ")}]`,
    `  max_regressions: ${rules.maxRegressions}`,
    rules.maxCostIncrease === null ? "  # no cost cap" : `  max_cost_increase: ${rules.maxCostIncrease.toFixed(2)}`,
  ].join("\n");

  return (
    <>
      <div className="head">
        <div>
          <div className="crumb">{data.project} / Gate rules</div>
          <h1>Release rules</h1>
          <p>Change a rule and every stored result is graded again, here and on every release. No model calls.</p>
        </div>
        <div className="actions">
          <button className="btn" type="button" onClick={() => { resetRules(); toast("Back to the saved rules"); }} disabled={!isDraft}>Reset to saved</button>
          <button className="btn primary" type="button" onClick={() => navigator.clipboard?.writeText(yaml).then(() => toast("Copied the rules as golive.yml")).catch(() => toast("Couldn't reach the clipboard", "info"))}>Copy as golive.yml</button>
        </div>
      </div>
      <div className="cols">
        <div className="wide">
          <div className="rules" data-tour="rules">
            <div className="r"><div><b>Must pass the go-live gate</b><span className="h">{data.gateRules.map((g) => `${g.describe}${g.onFail === "partial" ? " (partial)" : ""}`).join(", ")}, and no critical failure, on every run.</span></div><Switch on={rules.requireGate} label="Must pass the go-live gate" onChange={(v) => set({ requireGate: v })} /></div>
            <div className="r"><div><b>New critical failures block</b><span className="h">{data.source === "sample" ? "A refund over $200, a refund under fraud review, or a refund the logged conversation never made." : data.checks.filter((c) => c.critical).map((c) => c.text).join(" ") || "Any check marked critical."}</span></div><span className="lock">ALWAYS ON</span></div>
            {groupsOf(data).map((g) => (
              <div className="r" key={g}>
                <div><b>Protect {g} conversations</b><span className="h">{g === "edge" ? "An" : "A"} {g} conversation that passes on fewer runs than in production blocks, whatever the overall score.</span></div>
                <Switch on={rules.protect.includes(g)} label={`Protect ${g} conversations`} onChange={(v) => toggleGroup(g, v)} />
              </div>
            ))}
            <div className="r"><div><b>Other regressions allowed</b><span className="h">More than this holds the release for a person to look at.</span></div>
              <div className="step"><button className="btn sq" type="button" aria-label="Allow fewer" onClick={() => set({ maxRegressions: Math.max(0, rules.maxRegressions - 1) })}>−</button><b><Roll value={rules.maxRegressions} /></b><button className="btn sq" type="button" aria-label="Allow more" onClick={() => set({ maxRegressions: Math.min(20, rules.maxRegressions + 1) })}>+</button></div>
            </div>
            <div className="r"><div><b>Cost per conversation may rise by</b><span className="h">Over this holds the release. Drag past 50% for no cap.</span></div>
              <Ruler label="Cost cap" min={0} max={NO_CAP} step={5} value={rules.maxCostIncrease === null ? NO_CAP : Math.round(rules.maxCostIncrease * 100)}
                format={(v) => (v >= NO_CAP ? "no cap" : `${v}%`)} onChange={(v) => set({ maxCostIncrease: v >= NO_CAP ? null : v / 100 })} />
            </div>
          </div>
          <pre className="yaml" aria-label="These rules as golive.yml">{yaml}</pre>
        </div>
        <div className="narrow" data-tour="decisions">
          <div className="head" style={{ alignItems: "baseline" }}><h2 className="h2">Decisions with these rules</h2><span className="mono faint" style={{ fontSize: 11 }}>{data.candidates.length} candidates</span></div>
          {groupsOf(data).includes("risky") && !rules.protect.includes("risky") && <div className="warn">Risky conversations are not protected. A candidate can ship while handling a risky case worse than production.</div>}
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
  const yours = data.source === "yours";
  return (
    <>
      <div className="head">
        <div>
          <div className="crumb">{data.project} / {yours ? "Your files" : "Imports and recordings"}</div>
          <h1>{yours ? "Your files" : "Imports and recordings"}</h1>
          <p>{yours ? "What you opened, read in this browser. Nothing was uploaded." : "Where the conversations came from, and the recorded replies every release is graded on."}</p>
        </div>
        {yours && <div className="actions"><a className="btn" href={href("project")}>Replace or remove</a></div>}
      </div>
      <div className="stat">
        {yours ? (
          <>
            <div><small>Conversations</small><b>{data.cases.length}</b><span>{groupsOf(data).join(", ")}</span></div>
            <div><small>Checks</small><b>{data.checks.length}</b><span>{data.checks.filter((c) => c.critical).length} critical</span></div>
            <div><small>Release folders</small><b>{data.files?.releases ?? 1}</b><span>{data.candidates.length} candidate{data.candidates.length === 1 ? "" : "s"}</span></div>
            <div><small>Also opened</small><b>{[data.files?.cases && "cases", data.files?.rules && "golive.yml"].filter(Boolean).join(", ") || "none"}</b><span>{data.files?.rules ? "rules from your golive.yml" : "rules start from golive-gate defaults"}</span></div>
          </>
        ) : (
          <>
            <div><small>Logged conversations</small><b>{data.imported.logged}</b><span>reviewed, with tool calls and results</span></div>
            <div><small>Sampled into the gate</small><b>{data.imported.sampled}</b><span>in proportion per group</span></div>
            <div><small>Scrubbed</small><b>{s ? s.email + s.phone + s.card : 0}</b><span>{s ? `${s.email} emails, ${s.phone} phones, ${s.card} cards` : ""}</span></div>
            <div><small>Runs per conversation</small><b>{data.runs}</b><span>so a slip on one run shows</span></div>
          </>
        )}
      </div>
      {!yours && s && (
        <div className="card">
          <h2>Import command</h2>
          <pre className="yaml" style={{ border: 0, padding: 0, background: "transparent" }}>{`$ golive import logs/conversations.jsonl --out cases.jsonl --sample ${data.imported.sampled} --seed 7
wrote ${data.imported.sampled} cases to cases.jsonl: ${groupsOf(data).map((g) => `${g} ${data.cases.filter((c) => c.group === g).length}`).join(", ")}
scrubbed: card ${s.card}, email ${s.email}, phone ${s.phone}`}</pre>
        </div>
      )}
      <div className="tw">
        <table style={{ minWidth: 760 }}>
          <thead><tr><th>{yours ? "Agent" : "Recording"}</th><th>Model</th><th>Replies</th><th>Go-live gate</th><th>{yours ? "Cost of these runs" : "Recording cost"}</th></tr></thead>
          <tbody>
            {agents.map((a) => {
              const all = Object.values(a.runs).flat();
              return (
                <tr key={a.key}>
                  <td><b style={{ fontWeight: 500 }}>{a.label}</b><span className="id">{yours ? a.note : `recordings/${a.key}.jsonl`}</span></td>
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
      {!yours && (
        <p className="muted" style={{ margin: 0 }}>
          Recorded once through the Claude API on {fmtDay(data.checkedOn)}, then replayed here and in CI for free. The store, customers and
          orders are made up. Built on <a href="https://github.com/pg2342-hub/golive-gate">golive-gate</a>, open source.
        </p>
      )}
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

/** Where a visitor brings their own agent: how to make the files, and a place to drop them. */
// Each step stays up long enough to read; a local import is otherwise over before the eye catches it.
const STEP_MS = 550;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ProjectPage({ onTour }: { onTour: () => void }) {
  const { project } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const [phase, setPhase] = useState("");
  const [done, setDone] = useState(false);
  const take = async (items: DataTransferItemList | null, list: FileList | null) => {
    setBusy(true);
    setDone(false);
    setError("");
    setPhase("Reading your files");
    try {
      const [files] = await Promise.all([readDrop(items, list), wait(STEP_MS)]);
      if (!files.length) throw new Error("No .json, .jsonl or .yml files in what you dropped.");
      await project.open(files, (p) => { setPhase(p); if (p.startsWith("Opened")) setDone(true); }, () => wait(STEP_MS));
      go();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="head">
        <div>
          <div className="crumb">Your project</div>
          <h1>Open your own agent&rsquo;s releases</h1>
          <p className="muted">golive-gate runs on your machine and writes a report folder. Drop it here and it opens in this browser. Nothing is uploaded.</p>
        </div>
        <div className="actions"><button className="btn" type="button" onClick={onTour}>Take the tour first</button></div>
      </div>
      {project.has && (
        <div className="card yours">
          <div><b>{project.name}</b><span className="muted"> is open in this browser.</span></div>
          <div className="actions">
            <button className="btn primary" type="button" onClick={() => { project.use("yours"); go(); }}>Open it</button>
            <button className="btn" type="button" onClick={() => { project.forget(); toast(`Removed ${project.name} from this browser`); }}>Remove it</button>
          </div>
        </div>
      )}
      <div className="card setup">
        <ol className="setup__steps">
          <li><b>Install golive-gate</b><pre>pip install golive-gate</pre></li>
          <li><b>Turn your logs into cases</b><span>Scrubs emails, phone numbers and card numbers on the way in.</span><pre>golive import logs.jsonl --out cases.jsonl</pre></li>
          <li><b>Run production against your candidate</b><span>Writes reports/release/ with both sides&rsquo; results.</span><pre>golive release golive.yml</pre></li>
          <li><b>Drop the reports/release folder here</b><span>Add cases.jsonl and golive.yml too, for the conversations and your rules. Several release folders become several candidates.</span></li>
        </ol>
        <label
          className={`drop${over ? " over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.items, e.dataTransfer.files); }}
        >
          {busy || done ? <Working label={phase} done={done} /> : (
            <>
              <span className="drop__ic" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M2.5 4.5a1 1 0 011-1h3l1.5 1.5h4.5a1 1 0 011 1v6a1 1 0 01-1 1h-9a1 1 0 01-1-1z" /><path d="M8 11V7.2M6.3 8.8L8 7.1l1.7 1.7" /></svg></span>
              <b>{over ? "Let go to open it" : "Drop the release folder here"}</b>
              <span>or <u>choose a folder</u> &middot; .json, .jsonl and .yml, read in this browser only</span>
            </>
          )}
          <input type="file" className="sr" multiple {...({ webkitdirectory: "" } as Record<string, string>)} onChange={(e) => take(null, e.target.files)} />
        </label>
        {error && <p className="err" role="alert">{error}</p>}
      </div>
    </>
  );
}
