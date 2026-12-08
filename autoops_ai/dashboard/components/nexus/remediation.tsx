"use client";

import { useEffect, useState } from "react";
import { LuArrowDown, LuArrowRight, LuArrowUp, LuCheck, LuCircleAlert, LuCodeXml, LuDownload, LuFlaskConical,
  LuGitBranch, LuGripVertical, LuInfo, LuListChecks, LuPlay, LuPlus, LuRotateCcw, LuShieldCheck, LuTrash2, LuWorkflow, LuX } from "react-icons/lu";
import { Dialog } from "./shell";
import { Heading } from "./Nexus";
import { Badge, Empty, functionalChecks, JsonView, ms, NextAction, Oracle, PanelTitle, pretty, short, Status } from "./ui";
import type { Branch, Command, Compilation, Plan, State, Step } from "./types";

type Base = { state: State; command: Command; locked: boolean; go: (id: string) => void };

function Diagnostics({ compiled }: { compiled: Compilation | null }) {
  if (!compiled) return <div className="nx-quiet">Validate the draft to see compiler output.</div>;
  if (compiled.ok) return <div className="nx-alert alert-green"><LuCheck /> OpsForge accepted this plan.</div>;
  return <div className="nx-diagnostics">{compiled.diagnostics.map((entry, i) =>
    <div key={i}><LuCircleAlert /><div><strong>{entry.code}</strong><p>{entry.message}</p>{entry.step && <details><summary>Affected step</summary><small>{entry.step}</small></details>}</div></div>)}</div>;
}

function DependencyGraph({ plan, edges, flagged }: { plan: Plan; edges: [string, string][]; flagged: Set<string> }) {
  const index = new Map(plan.steps.map((step, i) => [step.id, i]));
  return <div className="nx-plan-graph">
    <div className="nx-dependency-nodes">{plan.steps.map((step, i) => <div className={flagged.has(step.id) ? "is-flagged" : ""} key={step.id}>
      <span>{i + 1}</span><code>{pretty(step.action)}</code>
    </div>)}</div>
    <div className="nx-dependency-edges">{edges.length ? edges.map(([from, to]) => {
      const reversed = (index.get(from) ?? -1) > (index.get(to) ?? -1);
      return <div className={reversed ? "is-flagged" : ""} key={`${from}-${to}`}>
        <code>{from}</code><LuArrowRight /><code>{to}</code>{reversed && <Badge tone="red">Reversed order</Badge>}
      </div>;
    }) : <span>Independent actions or pending validation.</span>}</div>
  </div>;
}

export function Debugger({ state, command, locked, go, external, clearExternal, compiler = false }: Base & { external: Plan | null; clearExternal: () => void; compiler?: boolean }) {
  const incident = state.incident;
  const original = incident?.proposal;
  const [draft, setDraft] = useState<Plan | null>(external ?? incident?.compilation?.original ?? null);
  const [result, setResult] = useState<Compilation | null>(null);
  const [tab, setTab] = useState(compiler ? "Dependency graph" : "Actions");
  const [add, setAdd] = useState("");
  const [dragged, setDragged] = useState<number | null>(null);
  const [selectedEvidence, setSelectedEvidence] = useState("");
  const [dirty, setDirty] = useState(Boolean(external));
  const [correction, setCorrection] = useState(false);
  const plan = draft ?? original ?? { steps: [] };
  const compiled = dirty ? null : result ?? incident?.compilation ?? null;
  const flagged = new Set(compiled?.diagnostics.flatMap(issue => issue.step ? [issue.step] : []) ?? []);
  const changedOrder = Boolean(original?.steps.some((step, i) => plan.steps[i]?.id !== step.id));
  const writable = Boolean(incident && !["recovered", "execution_failed", "executing", "reset"].includes(incident.status) && !state.stopped && !locked);
  const change = (steps: Step[]) => { setDraft({ steps }); setDirty(true); setResult(null); };
  const reorder = (from: number, to: number) => {
    if (from === to || to < 0 || to >= plan.steps.length) return;
    const items = [...plan.steps];
    const [item] = items.splice(from, 1);
    items.splice(to, 0, item);
    change(items);
  };
  const update = (index: number, value: Partial<Step>) => change(plan.steps.map((step, i) => i === index ? { ...step, ...value } : step));
  useEffect(() => { if (external) clearExternal(); }, [external, clearExternal]);
  return <>
    <Heading title={compiler ? "OpsForge Compiler" : "Visual Plan Debugger"} description="Edit a structured repair, inspect its evidence, and validate it with OpsForge.">
      {incident && <><button className="nx-button" disabled={!original || locked} onClick={() => { setDraft(null); setResult(null); setDirty(true); }}><LuRotateCcw /> Reset draft</button>
        <button className="nx-button nx-primary" disabled={!writable} onClick={async () => {
          const value = await command<Compilation>("compile", { plan });
          if (value) { setResult(value); setDirty(false); }
        }}><LuShieldCheck /> Validate plan</button></>}
    </Heading>
    {!incident ? <section className="nx-panel"><Empty title="No incident plan"
      action={<NextAction onClick={() => go("chaos")}>Start experiment</NextAction>}>A proposal becomes available after the incident has observable evidence.</Empty></section> : <>
      <div className="nx-editor-layout">
        <section className={`nx-panel ${correction ? "nx-corrected" : ""}`} onAnimationEnd={() => setCorrection(false)}>
          <PanelTitle icon={<LuCodeXml />} title="Editable Candidate" subtitle="Targets, transitions, and evidence bindings">
            {dirty ? <Badge tone="amber">Draft changed</Badge> : <Badge tone="cyan">{plan.steps.length} actions</Badge>}
          </PanelTitle>
          <div className="nx-tabbar">{["Actions", "Dependency graph", "JSON", "Evidence map", "Mutation preview", "Plan comparison"].map(item =>
            <button key={item} onClick={() => setTab(item)} aria-pressed={tab === item}>{item}</button>)}</div>
          <div className="nx-panel-body">
            {tab === "Actions" && <div className="nx-action-list">
              {!plan.steps.length && <Empty title="No actions proposed">Collect binding evidence or add an approved capability to construct a judge plan.</Empty>}
              {plan.steps.map((step, index) => <article key={step.id} className={`nx-step ${dragged === index ? "dragged" : ""} ${flagged.has(step.id) ? "is-flagged" : ""}`}
                onDragOver={event => { if (dragged !== null) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; } }}
                onDrop={event => { event.preventDefault(); if (dragged !== null) reorder(dragged, index); setDragged(null); }}>
                <div className="nx-step-head">
                  <button draggable={writable} onDragStart={event => { event.dataTransfer.setData("text/plain", step.id); event.dataTransfer.effectAllowed = "move"; setDragged(index); }}
                    onDragEnd={() => setDragged(null)} className="nx-icon-button nx-drag" aria-label={`Drag ${step.action}`} title="Drag to reorder">
                    <LuGripVertical /></button>
                  <div><strong>{state.catalogue.find(item => item.action === step.action)?.label ?? pretty(step.action)}</strong>
                    <code>{step.target}</code></div>
                  <button aria-label="Move action up" title="Move action up" className="nx-icon-button" disabled={!writable || index === 0} onClick={() => reorder(index, index - 1)}><LuArrowUp /></button>
                  <button aria-label="Move action down" title="Move action down" className="nx-icon-button" disabled={!writable || index === plan.steps.length - 1} onClick={() => reorder(index, index + 1)}><LuArrowDown /></button>
                  <button aria-label={`Remove ${step.action}`} title="Remove action" className="nx-icon-button" disabled={!writable}
                    onClick={() => change(plan.steps.filter((_, i) => i !== index))}><LuTrash2 /></button>
                </div>
                <div className="nx-step-fields">{(["expected", "desired", "rollback"] as const).map(key =>
                  <label className="nx-field" key={key}>{key}<input type="number" disabled={!writable} value={step[key] ?? ""}
                    onChange={event => update(index, { [key]: event.target.value === "" ? null : Number(event.target.value) })} /></label>)}
                  <label className="nx-field">Evidence<select aria-label={`Evidence for ${step.action}`} disabled={!writable} value={step.evidence[0] ?? ""}
                    onChange={event => update(index, { evidence: event.target.value ? [event.target.value] : [] })}>
                    <option value="">Unbound</option>{incident.evidence.map(row => <option key={row.id} value={row.id}>{row.id.split("-").at(-1)} · {pretty(row.probe)}</option>)}
                  </select></label>
                </div>
                <p>{state.catalogue.find(item => item.action === step.action)?.effect}</p>
              </article>)}
              <div className="nx-action-add"><select aria-label="Approved capability catalogue" value={add} onChange={event => setAdd(event.target.value)}>
                <option value="">Select capability</option>{state.catalogue.filter(item => !plan.steps.some(step => step.action === item.action)).map(item =>
                  <option key={item.action} value={item.action}>{item.label}</option>)}</select>
                <button className="nx-button" disabled={!writable || !add || plan.steps.length >= 6} onClick={async () => {
                  const next = await command<Step>("step", { action: add });
                  if (next) { change([...plan.steps, next]); setAdd(""); }
                }}><LuPlus /> Add action</button></div>
            </div>}
            {tab === "Dependency graph" && <DependencyGraph plan={plan} flagged={flagged} edges={compiled?.edges ?? plan.steps.flatMap(step => step.depends_on.map(dep => [dep, step.id] as [string, string]))} />}
            {tab === "JSON" && <JsonView value={plan} />}
            {tab === "Evidence map" && <><div className="nx-evidence-strip">{plan.steps.flatMap(step => step.evidence).map((id, i) =>
              <button key={`${id}-${i}`} onClick={() => setSelectedEvidence(id)}>{id}</button>)}</div>
              {selectedEvidence ? <JsonView value={incident.evidence.find(row => row.id === selectedEvidence) ?? "Missing evidence"} /> : <div className="nx-quiet">Select a cited observation.</div>}</>}
            {tab === "Mutation preview" && <div className="nx-table-scroll"><table className="nx-table"><thead><tr><th>Owned resource</th><th>Before</th><th>After</th><th>Rollback</th></tr></thead>
              <tbody>{plan.steps.map(step => <tr key={step.id}><td>{step.target}</td><td>{step.expected ?? "—"}</td><td>{step.desired ?? "—"}</td><td>{step.rollback ?? "—"}</td></tr>)}</tbody></table></div>}
            {tab === "Plan comparison" && <div className="nx-plan-comparison-view">
              {changedOrder && <Badge tone="amber">Draft order changed</Badge>}
        {compiled?.compiled && original && <div className="nx-inline-diff"><span>Changed steps</span>{compiled.compiled.steps.map((step, index) => {
          const before = original.steps.findIndex(row => row.id === step.id);
          if (before === index && JSON.stringify(original.steps[before]) === JSON.stringify(step)) return null;
          return <Badge tone="cyan" key={step.id}>{pretty(step.action)} · {before < 0 ? "added" : `${before + 1} → ${index + 1}`}</Badge>;
        })}{original.steps.filter(step => !compiled.compiled!.steps.some(row => row.id === step.id)).map(step =>
          <Badge tone="amber" key={step.id}>{pretty(step.action)} · removed</Badge>)}</div>}
        <div className="nx-plan-compare"><div><h3>Original proposal</h3><JsonView value={original ?? { steps: [] }} /></div>
          <div><h3>Compiled candidate</h3>{compiled?.compiled ? <JsonView value={compiled.compiled} /> : <div className="nx-quiet">No compiled candidate</div>}</div></div>
            </div>}
          </div>
        </section>
        <section className="nx-panel nx-compiler-inspector">
          <PanelTitle icon={<LuListChecks />} title="OpsForge Compiler" subtitle={state.policy}><Badge tone="neutral">Policy gate</Badge></PanelTitle>
          <div className="nx-panel-body">
            <Diagnostics compiled={compiled} />
            {compiled?.suggestion && <div className="nx-actions"><button className="nx-button" disabled={!writable} onClick={() => { change(compiled.suggestion!.steps); setCorrection(true); }}>
              <LuWorkflow /> Apply suggested order</button></div>}
            {compiled?.ok && <><div className="nx-key-value"><span>Plan hash</span><code title={compiled.compiled_hash ?? ""}>{short(compiled.compiled_hash)}</code></div>
              <div className="nx-tags">{compiled.checks.map(check => <Badge key={check} tone="green">{check}</Badge>)}</div>
              <div className="nx-actions"><NextAction disabled={!writable} onClick={async () => {
                if (await command("compare", { plan })) go("parallel");
              }}>Run in sandbox</NextAction></div></>}
            {compiled && tab !== "Plan comparison" && <div className="nx-actions"><button className="nx-button nx-small" onClick={() => setTab("Plan comparison")}><LuGitBranch /> Compare plans</button></div>}
            {compiled?.transformations.length ? <details><summary>Transformation log</summary><JsonView value={compiled.transformations} /></details> : null}
          </div>
        </section>
      </div>
    </>}
  </>;
}

function checkCount(sample?: Branch["before"]) {
  if (!sample) return null;
  const results = functionalChecks(sample);
  return { healthy: results.filter(([, passed]) => passed).length, total: results.length };
}

function checkLabel(checks: ReturnType<typeof checkCount>) {
  return checks ? `${checks.healthy}/${checks.total}` : "Pending";
}

function BranchDetails({ branch, close }: { branch: Branch; close: () => void }) {
  const steps = branch.compilation?.compiled?.steps ?? branch.compilation?.original?.steps ?? [];
  return <Dialog name="Branch details" close={close} className="nx-inspection-drawer">
    <PanelTitle title={branch.title} subtitle="Branch details" icon={<LuGitBranch />}>
      <button className="nx-icon-button" aria-label="Close branch details" title="Close branch details" onClick={close}><LuX /></button>
    </PanelTitle>
    <div className="nx-panel-body nx-work-stack">
      <dl className="nx-detail-list">
        {branch.fingerprint && <><dt>Starting fingerprint</dt><dd><code>{branch.fingerprint}</code></dd></>}
        {branch.equivalent != null && <><dt>Equivalent starting state</dt><dd>{branch.equivalent ? "Verified" : "Failed"}</dd></>}
        {branch.outcome?.rollback && <><dt>Rollback</dt><dd>{branch.outcome.rollback}</dd></>}
      </dl>
      {branch.compilation && !branch.compilation.ok && <Diagnostics compiled={branch.compilation} />}
      {steps.length > 0 && <div className="nx-branch-plan">{steps.map(step => <div key={step.id}>
        <strong>{pretty(step.action)}</strong><code>{step.target} · {step.expected ?? "—"} → {step.desired ?? "—"}</code>
      </div>)}</div>}
      {branch.timeline.length > 0 && <ol className="nx-branch-timeline" aria-label="Execution timeline">{branch.timeline.map((event, index) =>
        <li key={index}><i /><span>{pretty(event.kind)}</span>{typeof event.detail.action === "string" && <code>{event.detail.action}</code>}</li>)}</ol>}
      {branch.outcome?.final && <Oracle sample={branch.outcome.final} />}
      <details className="nx-data-details"><summary>Raw branch evidence</summary>
        <JsonView value={{ before: branch.before, original: branch.compilation?.original, compiled: branch.compilation?.compiled,
          timeline: branch.timeline, provider: branch.provenance, after: branch.outcome?.final }} />
      </details>
    </div>
  </Dialog>;
}

function BranchPanel({ branch, recommended, inspect }: { branch: Branch; recommended: boolean; inspect: () => void }) {
  const initial = checkCount(branch.before);
  const final = checkCount(branch.outcome?.final);
  const condition = branch.compilation ? branch.compilation.ok ? "Validated" : "Compiler rejected" : branch.id === "observe" ? "Observation only" : "No plan";
  const inference = branch.provenance.total_tokens ?? branch.provenance.tokens;
  const skipped = branch.status === "unavailable" && !branch.compilation && !branch.before;
  const validation = branch.compilation?.diagnostics[0]?.message;
  return <article className={`nx-panel nx-branch branch-${branch.status} ${recommended ? "branch-recommended" : ""}`} data-branch={branch.id}>
    <PanelTitle title={branch.title} subtitle={branch.provenance.provider ?? "Offline mode"} icon={<LuGitBranch />}>
      <Status status={branch.status} />
    </PanelTitle>
    <div className="nx-branch-content" key={branch.status}>
      {skipped ? <div className="nx-branch-offline"><LuInfo /><p>{branch.provenance.error ?? "No live inference was available."}</p></div> : <>
        <div className="nx-branch-validation"><span>{condition}</span>{recommended && <Badge tone="green">Recommended</Badge>}</div>
        {initial && <div className="nx-branch-health">
          <div><small>Initial checks</small><strong>{checkLabel(initial)}</strong></div><LuArrowRight />
          <div><small>Final checks</small><strong className={branch.outcome?.passed ? "nx-green" : ""}>{checkLabel(final)}</strong></div>
        </div>}
        {validation && <p className="nx-branch-failure" title={validation}>{validation}</p>}
        {(branch.outcome || inference != null) && <dl className="nx-branch-metrics">
          {branch.outcome && <div><dt>Mutations</dt><dd>{branch.outcome.mutations.length}</dd></div>}
          {inference != null && <div><dt>{branch.provenance.total_tokens != null ? "Total tokens" : "Output tokens"}</dt><dd>{inference}</dd></div>}
          {branch.outcome?.duration_ms != null && <div><dt>Duration</dt><dd>{ms(branch.outcome.duration_ms)}</dd></div>}
        </dl>}
        {branch.outcome?.error && !validation && branch.id !== "observe" && <p className="nx-branch-failure">{branch.outcome.error}</p>}
      </>}
      {!skipped || branch.provenance.raw ? <button className="nx-inline nx-branch-inspect" onClick={inspect}>Inspect branch <LuArrowRight /></button> : null}
    </div>
  </article>;
}

export function ParallelLab({ state, command, locked, go }: Base) {
  const [inspection, setInspection] = useState("");
  const incident = state.incident;
  const branches = incident?.branches ?? [];
  const inspected = branches.find(branch => branch.id === inspection);
  const maxDuration = Math.max(1, ...branches.map(branch => branch.outcome?.duration_ms ?? 0));
  return <>
    <Heading title="Parallel Recovery Laboratory" description="Compare measured repair outcomes from independent clones of the same fault.">
      <button className="nx-button nx-primary" disabled={!incident || locked || state.stopped || ["recovered", "execution_failed"].includes(incident.status)}
        onClick={() => command("compare")}><LuFlaskConical /> Run branch comparison</button>
    </Heading>
    {state.busy === "compare" && <div className="nx-alert alert-cyan" role="status"><LuGitBranch /> Branch work is running in isolated clones.</div>}
    {branches.length ? <div className="nx-recovery-workspace nx-work-stack">
      {incident?.recommendation && <div className="nx-recommendation">
        <LuShieldCheck /><div><small>SANDBOX RECOMMENDATION</small><strong>{branches.find(item => item.id === incident.recommendation)?.title}</strong></div>
        <button className="nx-button nx-small" onClick={() => go("approval")}>Open approval <LuArrowRight /></button>
      </div>}
      <div className="nx-branch-grid" data-branches={branches.length}>{branches.map(branch =>
        <BranchPanel key={branch.id} branch={branch} recommended={incident?.recommendation === branch.id} inspect={() => setInspection(branch.id)} />)}</div>
      <section className="nx-panel nx-comparison">
        <PanelTitle title="Comparison Matrix" icon={<LuListChecks />} subtitle="Verified candidates rank by mutations and inference overhead." />
        <div className="nx-table-scroll"><table className="nx-table">
          <thead><tr><th>Candidate</th><th>Initial → final checks</th><th>Compiler</th><th>Mutations</th><th>Inference</th><th>Recovery duration</th></tr></thead>
          <tbody>{branches.map(branch => {
            const initial = checkCount(branch.before);
            const final = checkCount(branch.outcome?.final);
            const duration = branch.outcome?.duration_ms;
            const inference = branch.provenance.total_tokens ?? branch.provenance.tokens;
            return <tr key={branch.id} data-recommended={incident?.recommendation === branch.id}>
              <td>{branch.title}</td>
              {branch.status === "unavailable" && !initial ? <td colSpan={5} className="nx-muted">{branch.provenance.error ?? "No live inference was available."}</td> : <>
                <td>{initial ? <div className="nx-comparison-checks">
                  <span>{checkLabel(initial)} → {checkLabel(final)}</span>
                  {final && <progress aria-label={`${branch.title} final functional checks`} value={final.healthy} max={final.total} />}
                </div> : "—"}</td>
                <td>{branch.compilation ? branch.compilation.ok ? "Accepted" : "Rejected" : "—"}</td>
                <td>{branch.outcome?.mutations.length ?? "—"}</td>
                <td>{inference == null ? "—" : `${inference} tokens`}</td>
                <td>{duration != null ? <div className="nx-comparison-duration"><span>{ms(duration)}</span>
                  <progress aria-label={`${branch.title} measured duration`} value={duration} max={maxDuration} /></div> : "—"}</td>
              </>}
            </tr>;
          })}</tbody></table></div>
      </section>
      {inspected && <BranchDetails branch={inspected} close={() => setInspection("")} />}
    </div> : <section className="nx-panel nx-task-empty"><Empty title="No branch results yet" action={<NextAction onClick={() => go(incident ? "incident" : "chaos")}>
      {incident ? "Inspect incident evidence" : "Start experiment"}</NextAction>}>Run candidate plans against identical starting conditions to compare the outcomes.</Empty></section>}
  </>;
}

export function ApprovalCentre({ state, command, locked, go, openReplay }: Base & { openReplay: (id: string) => void }) {
  const [selected, setSelected] = useState("");
  const incident = state.incident;
  const candidates = incident?.branches.filter(branch => branch.status === "verified" && branch.equivalent) ?? [];
  const branch = candidates.find(row => row.id === selected) ?? candidates.find(row => row.id === incident?.recommendation) ?? candidates[0];
  const compiled = branch?.compilation;
  const approval = incident?.approval;
  const certificate = incident?.certificate;
  const writable = Boolean(branch && incident && incident.status !== "recovered" && incident.status !== "execution_failed" && !locked && !state.stopped);
  const review = (decision: string) => command("review", { branch: branch.id, decision, hash: compiled?.compiled_hash, fingerprint: branch.fingerprint });

  return <>
    <Heading title="Human Approval Centre" description="Review a sandboxed plan and authorize the exact live state transition.">
      {incident && <Badge tone="cyan">{incident.id}</Badge>}
    </Heading>
    {certificate && incident ? <div className="nx-approval-layout">
      <section className="nx-panel"><PanelTitle title="Recovery Record" icon={<LuShieldCheck />}><Status status={certificate.outcome.passed ? "verified" : "failed"} /></PanelTitle>
        <div className="nx-panel-body">
          <dl className="nx-detail-list"><dt>Approved by</dt><dd>{certificate.approval.approver}</dd><dt>Repair duration</dt><dd>{ms(certificate.outcome.duration_ms)}</dd>
            <dt>Rollback</dt><dd>{certificate.outcome.rollback}</dd><dt>Initial state</dt><dd>{short(certificate.initial_fingerprint)}</dd>
            <dt>Final state</dt><dd>{short(certificate.final_fingerprint)}</dd><dt>Plan hash</dt><dd>{short(certificate.compiled_hash)}</dd>
            <dt>Record SHA-256</dt><dd title={certificate.hash}>{short(certificate.hash)}</dd></dl>
          <div className="nx-actions"><a className="nx-button" href={`/api/nexus/record?id=${incident.id}`}><LuDownload /> JSON evidence</a>
            <a className="nx-button" href={`/api/nexus/report?id=${incident.id}`}><LuDownload /> Incident report</a>
            <NextAction onClick={() => openReplay(incident.id)}>Replay incident</NextAction></div>
        </div>
      </section>
      <section className="nx-panel"><PanelTitle title="Functional Verification" icon={<LuListChecks />} /><div className="nx-panel-body">
        <Oracle sample={certificate.outcome.final} /></div></section>
    </div> : !branch || !compiled ? <section className="nx-panel nx-task-empty"><Empty title="No candidate eligible for approval"
      action={<NextAction onClick={() => go("parallel")}>Open recovery laboratory</NextAction>}>An equivalent sandbox branch must pass every functional and control-service check.</Empty></section> : <>
      <div className="nx-approval-layout">
        <section className="nx-panel"><PanelTitle title="Candidate Authorization" icon={<LuShieldCheck />}><Badge tone="green">Sandbox verified</Badge></PanelTitle>
          <div className="nx-panel-body nx-form-stack">
            <label className="nx-field">Eligible candidate<select value={branch.id} onChange={event => setSelected(event.target.value)}>
              {candidates.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
            <dl className="nx-detail-list"><dt>Plan SHA-256</dt><dd title={compiled.compiled_hash ?? ""}>{short(compiled.compiled_hash)}</dd>
              <dt>Bound initial state</dt><dd title={branch.fingerprint ?? ""}>{short(branch.fingerprint)}</dd><dt>Scope</dt><dd>Owned local workload</dd>
              <dt>Execution budget</dt><dd>4 seconds, cooperative stop with rollback</dd></dl>
            <div className="nx-actions">
              <button className="nx-button nx-primary" disabled={!writable || approval?.branch === branch.id} onClick={() => review("approve")}><LuCheck /> Approve candidate</button>
              <button className="nx-button" disabled={!writable} onClick={() => review("reject")}><LuX /> Reject</button>
              <button className="nx-button" disabled={!writable} onClick={async () => { if (await review("modify")) go("debugger"); }}>Request modification</button>
            </div>
            {approval?.branch === branch.id && <div className="nx-alert alert-green"><LuShieldCheck /> Exact plan approved by {approval.approver}.
              <button className="nx-button nx-primary" disabled={!writable} onClick={() => command("execute", { approval: approval.id })}><LuPlay /> Execute approved repair</button></div>}
          </div>
        </section>
        <div className="nx-work-stack">
          <section className="nx-panel"><PanelTitle title="Policy and Functional Checks" icon={<LuListChecks />} />
            <div className="nx-panel-body"><Oracle sample={branch.outcome?.final} />
              <details className="nx-data-details"><summary>Verified policy checks</summary>
                <div className="nx-tags">{compiled.checks.map(check => <Badge key={check} tone="green">{check}</Badge>)}</div></details>
            </div></section>
          <section className="nx-panel"><PanelTitle title="Planned Resource Changes" icon={<LuWorkflow />} />
        <div className="nx-table-scroll"><table className="nx-table"><thead><tr><th>Capability</th><th>Resource</th><th>Change</th><th>Rollback</th><th>Evidence</th></tr></thead>
          <tbody>{compiled.compiled?.steps.map(step => <tr key={step.id}><td>{pretty(step.action)}</td><td>{step.target}</td>
            <td>{step.expected} → {step.desired}</td><td>{step.rollback}</td><td>{step.evidence.map(id => <code key={id} title={id}>{id.split("-").at(-1) ?? id} </code>)}</td></tr>)}</tbody></table></div></section>
        </div>
      </div>
    </>}
  </>;
}
