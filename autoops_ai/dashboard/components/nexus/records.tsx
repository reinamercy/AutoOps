"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { LuActivity, LuArrowRight, LuBookOpen, LuChartColumnIncreasing, LuChevronLeft, LuChevronRight, LuDownload,
  LuHistory, LuMessageSquare, LuPause, LuPlay, LuShieldCheck } from "react-icons/lu";
import { Heading } from "./Nexus";
import { Badge, Empty, Events, formatDate, formatTime, functionalChecks, JsonView, ms, NextAction, PanelTitle, pretty, short, Status } from "./ui";
import Topology from "./Topology";
import type { Replay, State } from "./types";

const get = async <T,>(path: string, signal?: AbortSignal): Promise<T> => {
  const reply = await fetch(`/api/nexus/${path}`, { signal, cache: "no-store" });
  const value = await reply.json();
  if (!reply.ok) throw new Error(value.error || "Could not load the record.");
  return value;
};

export function TimeMachine({ state, selected, initialSequence, select }: {
  state: State; selected: string; initialSequence?: number; select: (id: string) => void;
}) {
  const key = selected || state.incident?.id || state.history[0]?.id || "";
  const [replay, setReplay] = useState<Replay | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [showUnchanged, setShowUnchanged] = useState(false);
  const [comparisonPoint, setComparisonPoint] = useState<"first" | "selected">("first");
  const journal = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    setReplay(null);
    setError("");
    setIndex(0);
    setPlaying(false);
    if (key) get<Replay>(`replay?id=${encodeURIComponent(key)}`, controller.signal).then(data => {
      setReplay(data);
      if (initialSequence) setIndex(Math.max(0, data.events.findIndex(row => row.sequence === initialSequence)));
    }).catch(err => { if (err.name !== "AbortError") setError(err.message); });
    return () => controller.abort();
  }, [key, initialSequence, version]);
  const last = (replay?.events.length ?? 1) - 1;
  useEffect(() => {
    if (!playing || index >= last) return;
    const timeout = window.setTimeout(() => {
      setIndex(index + 1);
      if (index + 1 >= last) setPlaying(false);
    }, 750 / speed);
    return () => window.clearTimeout(timeout);
  }, [index, last, playing, speed]);
  const event = replay?.events[index];
  const sequence = event?.sequence;
  useEffect(() => {
    const scroller = journal.current?.querySelector(".nx-event-list");
    const current = scroller?.querySelector('[aria-current="true"]');
    if (!scroller || !current) return;
    const list = scroller.getBoundingClientRect();
    const row = current.getBoundingClientRect();
    if (row.top < list.top) scroller.scrollTop += row.top - list.top;
    else if (row.bottom > list.bottom) scroller.scrollTop += row.bottom - list.bottom;
  }, [sequence]);

  const seek = (step: number) => { setPlaying(false); setIndex(step); };
  const firstSample = replay && (comparisonPoint === "selected" && event ? event.snapshot.telemetry : replay.events[0]?.snapshot.telemetry);
  const lastSample = replay?.events[last]?.snapshot.telemetry;
  const checks = firstSample && lastSample ? functionalChecks(firstSample).map(([label, before], i) => ({
    label, before, after: functionalChecks(lastSample)[i][1],
  })) : [];
  const changes = checks.filter(row => row.before !== row.after);

  return <>
    <Heading title="Incident Time Machine" description="Inspect recorded infrastructure states and replay the evidence trail.">
      <Badge tone="amber" dot>Recorded visualization</Badge>
      {key && <button className="nx-button" onClick={() => setVersion(value => value + 1)}><LuHistory /> Reload journal</button>}
    </Heading>
    {error && <div role="alert" className="nx-alert">{error}</div>}
    {!key ? <section className="nx-panel nx-task-empty"><Empty title="No recorded incidents">Run an experiment to populate the replay journal.</Empty></section> : <>
      <div className="nx-work-stack nx-replay-workspace">
        <section className="nx-panel nx-replay-controls" aria-label="Replay controls">
          <div className="nx-replay-controls-top">
            {event ? <div className="nx-replay-current"><small>EVENT {index + 1} OF {last + 1} · {formatTime(event.at)}</small>
              <strong>{event.detail.summary}</strong></div> : <span>{error ? "Journal unavailable" : "Loading the local journal…"}</span>}
            <div className="nx-replay-record">
              {replay && <Badge tone={replay.integrity ? "green" : "red"} dot>{replay.integrity ? "Journal integrity verified" : "Integrity mismatch"}</Badge>}
              <select aria-label="Recorded incident" value={key} onChange={change => select(change.target.value)}>
                {state.history.map(row => <option key={row.id} value={row.id}>{row.id} · {pretty(row.status)}</option>)}</select>
            </div>
          </div>
          {event && <div className="nx-playback">
            <button className="nx-icon-button" aria-label="Previous event" title="Previous event" disabled={index === 0} onClick={() => seek(index - 1)}><LuChevronLeft /></button>
            <button className="nx-button nx-primary nx-small" onClick={() => { if (!playing && index >= last) setIndex(0); setPlaying(!playing && last > 0); }}>
              {playing ? <><LuPause /> Pause</> : <><LuPlay /> Play</>}</button>
            <button className="nx-icon-button" aria-label="Next event" title="Next event" disabled={index >= last} onClick={() => seek(index + 1)}><LuChevronRight /></button>
            <select aria-label="Playback speed" value={speed} onChange={change => setSpeed(Number(change.target.value))}>
              {[.5, 1, 2, 4].map(value => <option key={value} value={value}>{value}×</option>)}</select>
            <progress aria-label="Replay progress" value={index + 1} max={last + 1} />
            <a className="nx-button nx-small" href={`/api/nexus/record?id=${key}`}><LuDownload /> JSON evidence</a>
            <a className="nx-button nx-small" href={`/api/nexus/report?id=${key}`}><LuDownload /> Report</a>
          </div>}
        </section>
        {event && replay && <>
          <div className="nx-replay-center">
            <div className="nx-work-stack">
              <div className="nx-case-strip nx-recorded-metrics">
                <span><small>Recorded state</small><Status status={event.snapshot.status} /></span>
                <span><small>Healthy components</small><strong>{Object.values(event.snapshot.services).filter(check => check.ok).length}/{Object.keys(event.snapshot.services).length}</strong></span>
                <span><small>Gateway latency</small><strong>{ms(event.snapshot.services.gateway?.ms)}</strong></span>
                <span><small>Database latency</small><strong>{ms(event.snapshot.services.sqlite?.ms)}</strong></span>
              </div>
              <Topology state={state} sample={event.snapshot.telemetry} replay compact />
              <section className="nx-panel nx-replay-timeline">
                <PanelTitle title="Timeline" icon={<LuHistory />}>
                  {["anomaly", "comparison_finished", "approved", "recovered"].map(kind => {
                    const target = replay.events.findIndex(row => row.kind === kind);
                    return target >= 0 && <button key={kind} className="nx-button nx-small" onClick={() => seek(target)}>{pretty(kind)}</button>;
                  })}
                </PanelTitle>
                <div className="nx-timeline-controls">
                  <input aria-label="Scrub recorded timeline" type="range" min={0} max={last} value={index} onChange={change => seek(Number(change.target.value))} />
                  <div className="nx-timeline-markers" aria-label="Recorded event milestones">
                    {replay.events.map((row, i) => {
                      const milestone = ["baseline", "anomaly", "compiled", "comparison_finished", "approved", "recovered", "execution_failed"].includes(row.kind);
                      return milestone && <button className={`milestone event-${row.kind}`} key={row.sequence} style={{ left: `${last ? i / last * 100 : 0}%` }}
                        aria-current={i === index ? "step" : undefined} aria-label={`Event ${row.sequence}: ${row.detail.summary}`}
                        title={`${formatTime(row.at)} · ${row.detail.summary}`} onClick={() => seek(i)}><i /></button>;
                    })}
                  </div>
                </div>
              </section>
            </div>
            <section className="nx-panel nx-replay-journal">
              <PanelTitle title="Journal Events" icon={<LuActivity />} subtitle={`${replay.events.length} events · scroll to browse`} />
              <div ref={journal}><Events rows={replay.events} selected={sequence}
                select={row => seek(replay.events.findIndex(item => item.sequence === row.sequence))} /></div>
              <div className="nx-selected-event">
                <div><strong>Event {event.sequence}</strong><time>{formatTime(event.at)}</time></div>
                <p>{event.detail.summary}</p>
                <details key={event.sequence} className="nx-data-details"><summary>Raw event detail</summary><JsonView value={event.detail} /></details>
              </div>
            </section>
          </div>
          {!!checks.length && <section className="nx-panel nx-replay-compare">
            <PanelTitle title="Functional State Comparison" icon={<LuShieldCheck />}>
              <select aria-label="Comparison starting state" value={comparisonPoint}
                onChange={change => setComparisonPoint(change.target.value === "selected" ? "selected" : "first")}>
                <option value="first">First vs last record</option><option value="selected">Selected vs last record</option>
              </select>
              <button className="nx-button nx-small" aria-expanded={showUnchanged} onClick={() => setShowUnchanged(!showUnchanged)}>
                {showUnchanged ? "Hide unchanged" : `Show ${checks.length - changes.length} unchanged`}
              </button>
            </PanelTitle>
            {!showUnchanged && !changes.length ? <p className="nx-compare-summary">All {checks.length} functional checks match.</p> :
              <div className="nx-table-scroll"><table className="nx-table">
                <thead><tr><th>Check</th><th>{comparisonPoint === "selected" ? "Selected event" : "First record"}</th><th>Last record</th></tr></thead>
                <tbody>{(showUnchanged ? checks : changes).map(row => <tr key={row.label} data-changed={row.before !== row.after}>
                  <th scope="row">{row.label}</th>
                  <td className={row.before !== row.after ? row.before ? "nx-green" : "nx-red" : ""}>{row.before ? "Passed" : "Failed"}</td>
                  <td className={row.before !== row.after ? row.after ? "nx-green" : "nx-red" : ""}>{row.after ? "Passed" : "Failed"}</td>
                </tr>)}</tbody>
              </table></div>}
          </section>}
        </>}
      </div>
    </>}
  </>;
}

export function Copilot({ state, openReplay }: { state: State; openReplay: (id: string, sequence?: number) => void }) {
  const [selected, setSelected] = useState("");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState<{ text: string; provider: string; citations: { sequence: number; summary: string }[] } | null>(null);
  const key = selected || state.incident?.id || state.history[0]?.id || "";
  const ask = async (value: string) => {
    setBusy(true);
    setQuestion(value);
    setError("");
    setAnswer(null);
    try { setAnswer(await get(`copilot?id=${key}&q=${encodeURIComponent(value)}`)); }
    catch (err) { setError(err instanceof Error ? err.message : "Copilot query failed."); }
    finally { setBusy(false); }
  };
  const submit = (event: FormEvent) => { event.preventDefault(); if (question.trim() && key) void ask(question.trim()); };
  return <>
    <Heading title="Incident Copilot" description="Ask questions about observed evidence, compiler decisions, and recovery outcomes."><Badge tone="cyan">Journal-backed answers</Badge></Heading>
    <div className={`nx-copilot-layout ${answer ? "has-answer" : ""}`}>
    <section className="nx-panel nx-copilot">
      <PanelTitle title="Ask the Incident Journal" icon={<LuMessageSquare />}>
        {key && <select aria-label="Copilot incident" disabled={busy} value={key} onChange={event => { setSelected(event.target.value); setAnswer(null); }}>
          {state.history.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}</select>}
      </PanelTitle>
      <div className="nx-panel-body">
        {!key ? <Empty title="No incident evidence yet">Start an experiment to populate the journal.</Empty> : <>
          <div className="nx-prompts">{["What caused this incident?", "Why was Plan A rejected?", "What does the oracle verify?", "Why did the reference win?"].map(item =>
            <button className="nx-button" disabled={busy} key={item} onClick={() => ask(item)}>{item}</button>)}</div>
          <form className="nx-ask" onSubmit={submit}><input aria-label="Question" placeholder="Ask about a recorded incident…" maxLength={500}
            value={question} onChange={event => setQuestion(event.target.value)} /><button className="nx-button nx-primary" disabled={busy || !question.trim()} type="submit">
              {busy ? "Reading…" : "Ask"} <LuArrowRight /></button></form>
          {error && <div className="nx-alert" role="alert">{error}</div>}
        </>}
      </div>
    </section>
    {answer && <section className="nx-panel nx-answer-panel" aria-live="polite"><PanelTitle title="Journal Answer" icon={<LuBookOpen />}>
      <Badge tone="cyan">{answer.provider}</Badge></PanelTitle>
      <div className="nx-panel-body"><p>{answer.text}</p>
        <div className="nx-citations">{answer.citations.map(citation => <button className="nx-inline" key={citation.sequence}
          title={citation.summary} onClick={() => openReplay(key, citation.sequence)}>Event {citation.sequence} · {citation.summary}</button>)}</div>
      </div></section>}
    </div>
  </>;
}

type Stats = {
  incidents: number; verified: number; abstentions: number; probes: number; model_tokens: number; memory_reuses: number;
  recovery_ms: number[]; rejections: Record<string, number>; coverage: Record<string, number>;
  branches: Record<string, { attempts: number; verified: number; unavailable: number; rejected: number }>;
  scenarios: Record<string, { incidents: number; verified: number }>;
};
export function Analytics({ state, openReplay }: { state: State; openReplay: (id: string) => void }) {
  const [tab, setTab] = useState("Live development");
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const eventCount = state.history[0]?.events ?? 0;
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    if (tab === "Live development") get<Stats>("analytics", controller.signal).then(setStats)
      .catch(err => { if (err.name !== "AbortError") setError(err.message); });
    return () => controller.abort();
  }, [tab, refresh, eventCount]);
  return <>
    <Heading title="Intelligence & Research Analytics" description="Review measured outcomes from this lab and inspect verified recovery records.">
      <button className="nx-button" onClick={() => setRefresh(value => value + 1)}><LuChartColumnIncreasing /> Refresh results</button>
    </Heading>
    <div className="nx-tabbar nx-panel">{["Live development", "Frozen ICISS research", "Verified memory"].map(item =>
      <button key={item} aria-pressed={tab === item} onClick={() => setTab(item)}>{item}</button>)}</div>
    {error && <div className="nx-alert" role="alert">{error}</div>}
    {tab === "Live development" && (stats ? <>
      <div className="nx-case-strip">
        <span><small>Local incidents</small><strong>{stats.incidents}</strong></span>
        <span><small>Verified recoveries</small><strong>{stats.verified}</strong></span>
        <span><small>Incidents with abstention</small><strong>{stats.abstentions}</strong></span>
        <span><small>Diagnostic probes</small><strong>{stats.probes}</strong></span>
      </div>
      <div className="nx-analytics-layout"><div className="nx-work-stack">
        <section className="nx-panel"><PanelTitle title="Planner Outcomes" icon={<LuChartColumnIncreasing />} />
          <div className="nx-table-scroll"><table className="nx-table"><thead><tr><th>Candidate</th><th>Comparisons</th><th>Verified</th><th>Rejected</th><th>Unavailable</th></tr></thead>
            <tbody>{Object.entries(stats.branches).map(([name, row]) => <tr key={name}><td>{pretty(name)}</td><td>{row.attempts}</td><td><span className="nx-analytics-ratio">
              <progress aria-label={`${pretty(name)} verified comparisons`} value={row.verified} max={Math.max(1, row.attempts)} />{row.verified}</span></td>
              <td>{row.rejected}</td><td>{row.unavailable}</td></tr>)}</tbody></table></div>
          {!Object.keys(stats.branches).length && <div className="nx-quiet">No branch comparisons recorded</div>}
        </section>
      <section className="nx-panel"><PanelTitle title="Incident Ledger" subtitle="Real local lab runs" icon={<LuHistory />} />
        <div className="nx-table-scroll"><table className="nx-table"><thead><tr><th>Incident</th><th>Mechanism</th><th>Final state</th><th>Events</th><th>Repair timing</th></tr></thead>
          <tbody>{state.history.map(row => <tr key={row.id}><td><button className="nx-inline" onClick={() => openReplay(row.id)}>{row.id}</button></td>
            <td>{pretty(row.scenario ?? "unknown")}</td><td><Status status={row.status} /></td><td>{row.events}</td><td>{ms(row.recovery_ms)}</td></tr>)}</tbody></table></div>
        {!state.history.length && <div className="nx-quiet">No local incident records</div>}</section>
      </div>
        <section className="nx-panel"><PanelTitle title="Execution Measurements" icon={<LuActivity />} />
          <div className="nx-panel-body"><dl className="nx-detail-list"><dt>Mean verified repair duration</dt>
            <dd>{stats.recovery_ms.length ? ms(stats.recovery_ms.reduce((sum, value) => sum + value, 0) / stats.recovery_ms.length) : "—"}</dd>
            <dt>Reported model tokens</dt><dd>{stats.model_tokens}</dd><dt>Verified memory reuses</dt><dd>{stats.memory_reuses}</dd>
            {Object.entries(stats.coverage).map(([name, count]) => <div className="nx-dl-pair" key={name}><dt>{pretty(name)} verified</dt><dd>{count}</dd></div>)}
            {Object.entries(stats.rejections).map(([code, count]) => <div className="nx-dl-pair" key={code}><dt>Compiler {code}</dt><dd>{count}</dd></div>)}
          </dl></div>
        </section>
      </div>
    </> : <div className="nx-quiet">Loading local development measurements…</div>)}
    {tab === "Frozen ICISS research" && (
      <div className="nx-panel nx-quiet">The frozen ICISS study records are held separately from this release.</div>
    )}
    {tab === "Verified memory" && <MemoryPanel state={state} openReplay={openReplay} />}
  </>;
}

function MemoryPanel({ state, openReplay }: { state: State; openReplay: (id: string) => void }) {
  const [selection, setSelection] = useState("");
  const selected = state.memory.find(entry => entry.incident === selection) ?? state.memory[0];
  return selected ? <div className="nx-memory-layout">
    <section className="nx-panel">
      <PanelTitle title="Verified Recovery Memory" subtitle="Repairs that passed functional verification and independent controls" icon={<LuShieldCheck />} />
      <div className="nx-table-scroll"><table className="nx-table nx-memory-table">
        <thead><tr><th>Incident</th><th>Repair</th><th>Verified</th></tr></thead>
        <tbody>{state.memory.map(entry => <tr key={entry.incident} data-selected={selected.incident === entry.incident}>
          <td><button className="nx-inline" aria-pressed={selected.incident === entry.incident} onClick={() => setSelection(entry.incident)}>{entry.incident}</button></td>
          <td>{entry.actions.map(pretty).join(" → ")}</td><td>{formatDate(entry.at)}</td>
        </tr>)}</tbody>
      </table></div>
    </section>
    <section className="nx-panel">
      <PanelTitle title="Recovery Evidence" subtitle={selected.incident} icon={<LuShieldCheck />} />
      <div className="nx-panel-body nx-work-stack">
        <dl className="nx-detail-list"><dt>Record fingerprint</dt><dd><code title={selected.certificate_hash}>{short(selected.certificate_hash)}</code></dd>
          <dt>Linked observations</dt><dd>{selected.evidence.length}</dd></dl>
        <ul className="nx-memory-evidence">{selected.evidence.slice(0, 4).map(item => <li key={item.id}><code>{item.id.split("-").at(-1)}</code> {item.summary}</li>)}</ul>
        <details className="nx-data-details" key={selected.incident}><summary>Complete recovery record</summary><JsonView value={selected} /></details>
        <div><NextAction onClick={() => openReplay(selected.incident)}>View source incident</NextAction></div>
      </div>
    </section>
  </div> : <section className="nx-panel nx-task-empty"><Empty title="No verified recoveries yet">
    Complete an approved repair to add its evidence to recovery memory.</Empty></section>;
}

export function RecoveryMemory({ state, openReplay }: { state: State; openReplay: (id: string) => void }) {
  return <>
    <Heading title="Recovery Memory" description="Review verified repairs and replay the evidence behind each result.">
      <Badge tone="green">{state.memory.length} verified {state.memory.length === 1 ? "entry" : "entries"}</Badge>
    </Heading>
    <MemoryPanel state={state} openReplay={openReplay} />
  </>;
}
