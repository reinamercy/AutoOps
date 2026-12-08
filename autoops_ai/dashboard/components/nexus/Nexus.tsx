"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LuActivity, LuArrowDownRight, LuArrowRight, LuAudioLines, LuBell, LuBlocks, LuChartColumnIncreasing,
  LuChevronRight, LuCircleAlert, LuCircleCheck, LuCommand, LuFlaskConical, LuGitBranch, LuHistory, LuLayoutDashboard,
  LuDatabase, LuMaximize, LuMenu, LuMessageSquare, LuMoon, LuPanelLeftClose, LuPanelLeftOpen, LuRadio, LuRotateCcw, LuScanLine, LuSearch, LuSettings2, LuShieldCheck, LuShieldOff, LuSun, LuTimer, LuWorkflow, LuX,
  LuZap } from "react-icons/lu";
import type { Command, State } from "./types";
import { Badge, Empty, Events, NextAction, PanelTitle, pretty, Sparkline, Status } from "./ui";
import Topology from "./Topology";
import { Chaos, Intelligence, Observatory } from "./investigation";
import { ApprovalCentre, Debugger, ParallelLab } from "./remediation";
import { Analytics, Copilot, RecoveryMemory, TimeMachine } from "./records";
import { CommandPalette, Dialog, type PaletteItem } from "./shell";
import { useNexusTheme, type NexusPreference } from "./theme";
import TelemetryChart from "./TelemetryChart";

const groups = [
  { label: "Operations", links: [
    { id: "mission", label: "Mission Control", icon: LuLayoutDashboard },
    { id: "incident", label: "Incident Intelligence", icon: LuScanLine },
    { id: "chaos", label: "Chaos Laboratory", icon: LuFlaskConical },
  ] },
  { label: "Remediation", links: [
    { id: "observatory", label: "Agent Observatory", icon: LuWorkflow },
    { id: "compiler", label: "OpsForge Compiler", icon: LuBlocks },
    { id: "debugger", label: "Plan Debugger", icon: LuCommand },
    { id: "parallel", label: "Recovery Laboratory", icon: LuGitBranch },
    { id: "approval", label: "Approval Centre", icon: LuShieldCheck },
  ] },
  { label: "Intelligence", links: [
    { id: "time", label: "Incident Time Machine", icon: LuHistory },
    { id: "memory", label: "Recovery Memory", icon: LuDatabase },
    { id: "copilot", label: "Incident Copilot", icon: LuMessageSquare },
    { id: "analytics", label: "Research Analytics", icon: LuChartColumnIncreasing },
  ] },
];
const screens = groups.flatMap(group => group.links);

export function Heading({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return <div className="nx-heading"><div><h1>{title}</h1><p>{description}</p></div>{children && <div className="nx-heading-actions">{children}</div>}</div>;
}

function StageList({ state }: { state: State }) {
  const incident = state.incident;
  const stages = ["monitor", "diagnose", "compile", "sandbox", "approve", "verify"];
  const titles = Object.fromEntries(state.pipeline);
  return <div className="nx-stage-list">{stages.map(id => {
    const stage = incident?.stages[id];
    const status = stage?.status ?? (id === "monitor" ? "running" : "waiting");
    return <div className={`nx-stage-row stage-${status}`} key={id}>
      <span className="nx-stage-indicator">{status === "done" ? <LuCircleCheck /> : status === "blocked" ? <LuCircleAlert /> : <i />}</span>
      <span>{titles[id]}</span><small>{status === "done" ? "Complete" : status === "running" ? "Active" : pretty(status)}</small>
    </div>;
  })}</div>;
}

function Mission({ state, go, service }: { state: State; go: (screen: string) => void; service: string }) {
  const incident = state.incident;
  const active = incident && !["recovered", "reset", "abstained"].includes(incident.status);
  const series = state.telemetry.slice(-24);
  const requestIds = ["gateway", "delivery", "http_control", "sqlite"];
  const errors = (sample: State["sample"]) => requestIds.filter(id => !sample.services[id]?.ok).length / requestIds.length * 100;
  const latency = (sample: State["sample"]) => sample.services.gateway?.ms ?? 0;
  const probeRate = series.slice(1).map((sample, index) => requestIds.length / Math.max(.1, sample.at - series[index].at));
  const errorRate = errors(state.sample);
  const gatewayLatency = latency(state.sample);
  const metrics = [
    { title: "PROBE RATE", value: probeRate.length ? probeRate[probeRate.length - 1].toFixed(1) : "—", unit: "/ sec", caption: "HTTP and SQLite checks", icon: LuAudioLines, tone: "cyan", values: probeRate },
    { title: "PROBE ERROR RATE", value: errorRate.toFixed(1), unit: "%", caption: "Latest functional checks", icon: LuCircleAlert, tone: errorRate ? "red" : "green", values: series.map(errors) },
    { title: "GATEWAY LATENCY", value: gatewayLatency.toFixed(1), unit: "ms", caption: "Routed HTTP round trip", icon: LuTimer, tone: "violet", values: series.map(latency) },
    { title: "ACTIVE INCIDENTS", value: active ? "1" : "0", unit: "", caption: incident ? incident.id : "No open incidents", icon: LuActivity, tone: active ? "amber" : "neutral" },
  ];
  return <>
    <Heading title="Mission Control" description="Live service health, incident activity, and recovery progress.">
      <button className="nx-button" onClick={() => go("time")}><LuHistory /> Incident replay</button>
      <button className="nx-button nx-primary" onClick={() => go("chaos")}><LuFlaskConical /> Launch chaos lab</button>
    </Heading>
    <div className="nx-metric-grid">{metrics.map(({ title, value, unit, caption, icon: Icon, tone, values }) =>
      <section className="nx-panel nx-metric" key={title}>
        <div className="nx-metric-top"><span>{title}</span><Icon className={`chart-${tone}`} /></div>
        <div className="nx-metric-value">{value} {unit && <small>{unit}</small>}</div>
        <div className="nx-metric-foot"><span>{caption}</span>{values && <Sparkline values={values} tone={tone} />}</div>
      </section>)}</div>
    <div className="nx-mission-layout">
      <div className="nx-work-stack">
        <Topology state={state} focusService={service} />
        <section className="nx-panel nx-mission-telemetry">
          <PanelTitle title="Live Telemetry" icon={<LuActivity />} subtitle="Gateway and database probe latency" />
          <TelemetryChart samples={state.telemetry} />
        </section>
      </div>
      <aside className="nx-work-stack" aria-label="Incident and recovery activity">
        <section className={`nx-panel nx-environment ${active ? "nx-incident-open" : ""}`}>
          <PanelTitle title={incident ? "Latest Incident" : "Workload Status"} icon={<LuRadio />}>
            <Status status={incident?.status ?? "healthy"} />
          </PanelTitle>
          <div className="nx-environment-body"><strong>{incident ? (state.challenge ? "Challenge incident" : state.scenarios.find(item => item.id === incident.fault)?.title) : "All checks passing"}</strong>
            <small>{incident?.id ?? state.environment}{active && incident.severity ? ` · ${incident.severity} severity` : ""}</small></div>
          {incident ? <button className="nx-panel-link" onClick={() => go("incident")}>Inspect incident <LuArrowRight /></button>
            : <button className="nx-panel-link" onClick={() => go("chaos")}>Choose a fault scenario <LuArrowRight /></button>}
        </section>
        <section className="nx-panel nx-pipeline">
          <PanelTitle title="Recovery Pipeline" icon={<LuWorkflow />} subtitle="Live incident stages" />
          <StageList state={state} />
          <button className="nx-panel-link" onClick={() => go("observatory")}>Open Agent Observatory <LuArrowRight /></button>
        </section>
        {incident?.events.length ? <section className="nx-panel">
          <PanelTitle title="Recent Events" icon={<LuHistory />}><button className="nx-icon-button" aria-label="Open incident time machine" title="Open incident time machine" onClick={() => go("time")}><LuArrowDownRight /></button></PanelTitle>
          <Events rows={incident.events.slice(-3).reverse()} />
        </section> : null}
      </aside>
    </div>
  </>;
}

type Density = "comfortable" | "compact";

function routeFromHash() {
  const id = window.location.hash.slice(1);
  return screens.some(item => item.id === id) ? id : "mission";
}

function scrollHost() {
  const app = document.querySelector(".nx-app");
  return app && (document.fullscreenElement === app || app.classList.contains("nx-presentation")) ? app : null;
}

function pageOffset() {
  return scrollHost()?.scrollTop ?? window.scrollY;
}

function scrollPage(top: number) {
  const host = scrollHost();
  if (host) host.scrollTo(0, top);
  else window.scrollTo(0, top);
}

export default function Nexus({ initialTheme, initialDensity }: {
  initialTheme: NexusPreference; initialDensity: Density;
}) {
  const { theme, preference, setPreference } = useNexusTheme(initialTheme);
  const [overlay, setOverlay] = useState<"commands" | "notifications" | "settings" | null>(null);
  const [seen, setSeen] = useState("");
  const [toast, setToast] = useState<{ message: string; tone: "amber" | "green" | "red" } | null>(null);
  const lastNotification = useRef<string | undefined>(undefined);
  const [collapsed, setCollapsed] = useState(false);
  const [service, setService] = useState("");
  const [scenario, setScenario] = useState("");
  const [state, setState] = useState<State>();
  const [screen, setScreen] = useState("mission");
  const [density, updateDensity] = useState(initialDensity);
  const route = useRef(screen);
  const offsets = useRef<Record<string, number>>({});
  const pendingOffset = useRef(0);
  const [connection, setConnection] = useState("connecting");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [recordId, setRecordId] = useState("");
  const [seek, setSeek] = useState<number | undefined>();
  const [externalPlan, setExternalPlan] = useState<import("./types").Plan | null>(null);
  const [retry, setRetry] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [presentation, setPresentation] = useState(false);
  const presenting = fullscreen || presentation;
  const opposite = theme === "dark" ? "light" : "dark";
  const themeLabel = theme === "dark" ? "Nexus Dark" : "Ivory & Espresso";
  const ThemeIcon = theme === "dark" ? LuSun : LuMoon;

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOverlay(previous => previous === "commands" ? null : "commands");
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  useEffect(() => {
    if (!presentation) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPresentation(false);
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [presentation]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const saved = window.localStorage.getItem("autoops-nexus-density");
        if (saved === "compact" || saved === "comfortable") updateDensity(saved);
      } catch {
        // Use the server preference when storage is unavailable.
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  function setDensity(value: Density) {
    updateDensity(value);
    document.cookie = `nexus-density=${value}; Path=/nexus; Max-Age=31536000; SameSite=Lax`;
    try {
      window.localStorage.setItem("autoops-nexus-density", value);
    } catch {
      // The selected density still applies to this session.
    }
  }

  useLayoutEffect(() => {
    const top = pendingOffset.current;
    const content = document.getElementById("nx-main-content");
    if (!top || !content) {
      scrollPage(0);
      return;
    }
    function restore() {
      const host = scrollHost();
      const available = host ? host.scrollHeight - host.clientHeight
        : (document.scrollingElement?.scrollHeight ?? 0) - window.innerHeight;
      scrollPage(Math.min(top, Math.max(0, available)));
      if (available >= top - 1) observer.disconnect();
      return available >= top - 1;
    }
    const observer = new ResizeObserver(restore);
    if (restore()) return;
    observer.observe(content);
    const stop = () => observer.disconnect();
    const timeout = window.setTimeout(stop, 1800);
    window.addEventListener("wheel", stop, { once: true, passive: true });
    window.addEventListener("pointerdown", stop, { once: true, passive: true });
    window.addEventListener("keydown", stop, { once: true });
    return () => {
      stop();
      window.clearTimeout(timeout);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", stop);
    };
  }, [screen]);
  useEffect(() => {
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    function readRoute() {
      const id = routeFromHash();
      if (id === route.current) return;
      offsets.current[route.current] = pageOffset();
      pendingOffset.current = offsets.current[id] ?? 0;
      route.current = id;
      setScreen(id);
      setNavOpen(false);
    }
    const frame = window.requestAnimationFrame(readRoute);
    window.addEventListener("popstate", readRoute);
    window.addEventListener("hashchange", readRoute);
    const updateFullscreen = () => setFullscreen(document.fullscreenElement === document.querySelector(".nx-app"));
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () => {
      window.cancelAnimationFrame(frame);
      window.history.scrollRestoration = previousRestoration;
      window.removeEventListener("popstate", readRoute);
      window.removeEventListener("hashchange", readRoute);
      document.removeEventListener("fullscreenchange", updateFullscreen);
    };
  }, []);

  useEffect(() => {
    let live = true;
    let streamed = false;
    let reconnectTimer: number | undefined;
    const controller = new AbortController();
    fetch("/api/nexus/state", { cache: "no-store", signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error("Local Nexus API did not respond.");
      const snapshot = await response.json() as State;
      if (live && !streamed) setState(snapshot);
    }).catch(err => { if (live && !streamed && err.name !== "AbortError") setConnection("disconnected"); });
    const stream = new EventSource("/api/nexus/stream");
    stream.onmessage = event => {
      streamed = true;
      window.clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
      setState(JSON.parse(event.data) as State);
      setConnection("live");
    };
    stream.onerror = () => {
      if (reconnectTimer == null) {
        reconnectTimer = window.setTimeout(() => setConnection("disconnected"), 1600);
      }
    };
    return () => { live = false; window.clearTimeout(reconnectTimer); stream.close(); controller.abort(); };
  }, [retry]);

  const command: Command = useCallback(async <T,>(name: string, input = {}) => {
    setSending(true);
    setError(null);
    try {
      const response = await fetch(`/api/nexus/${name}`, {
        method: "POST", headers: { "Content-Type": "application/json", "X-Nexus-Operator": "local" },
        body: JSON.stringify(input),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "The operator command failed.");
      return body as T;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nexus API unavailable.");
      return null;
    } finally {
      setSending(false);
    }
  }, []);

  const go = (id: string) => {
    if (route.current !== id) {
      offsets.current[route.current] = pageOffset();
      pendingOffset.current = 0;
      route.current = id;
      window.history.pushState(null, "", `#${id}`);
      setScreen(id);
    } else scrollPage(0);
    setService("");
    setScenario("");
    setNavOpen(false);
    setError(null);
  };
  const openReplay = (id: string, sequence?: number) => { setRecordId(id); setSeek(sequence); go("time"); };
  const toggleFullscreen = async () => {
    const app = document.querySelector(".nx-app");
    if (presentation) setPresentation(false);
    else if (document.fullscreenElement) await document.exitFullscreen();
    else if (app?.requestFullscreen) await app.requestFullscreen().catch(() => setPresentation(true));
    else setPresentation(true);
  };
  const incident = state?.incident;
  const feedback = incident?.events.findLast(row => ["anomaly", "recovered", "execution_failed"].includes(row.kind));
  const feedbackKey = feedback ? `${incident?.id}:${feedback.sequence}` : "";
  useEffect(() => {
    if (!state) return;
    const previous = lastNotification.current;
    lastNotification.current = feedbackKey;
    if (feedback && previous !== undefined && previous !== feedbackKey) {
      setToast({ message: feedback.detail.summary, tone: feedback.kind === "recovered" ? "green" : feedback.kind === "execution_failed" ? "red" : "amber" });
    }
  }, [state, feedback, feedbackKey]);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timeout);
  }, [toast]);
  const locked = sending || Boolean(state?.busy) || connection === "disconnected";
  const activeScreen = screens.find(item => item.id === screen) ?? screens[0];
  const showError = error || state?.error;
  const recordScreen = screen === "time";

  const latest = incident?.events.at(-1);
  const notificationKey = latest ? `${incident?.id}:${latest.sequence}` : "";
  const palette: PaletteItem[] = [
    ...screens.map(item => ({ label: item.label, group: "Page", run: () => go(item.id) })),
    ...(incident ? [{ label: incident.id, group: "Incident", hint: pretty(incident.status), run: () => go("incident") }] : []),
    ...(state?.services.map(item => ({ label: item.name, group: "Service", hint: item.kind,
      run: () => { go("mission"); setService(item.id); } })) ?? []),
    ...(state?.scenarios.map(item => ({ label: item.title, group: "Scenario", hint: "Open in Chaos Laboratory",
      run: () => { go("chaos"); setScenario(item.id); } })) ?? []),
    { label: "Display settings", group: "Settings", run: () => setOverlay("settings") },
    ...(["dark", "light", "system"] as const).map(value => ({
      label: { dark: "Nexus Dark", light: "Ivory & Espresso", system: "Use system appearance" }[value],
      group: "Appearance", run: () => setPreference(value),
    })),
  ];
  const closeOverlay = () => setOverlay(null);
  const judge = async () => {
    if (!state) return;
    const enabled = !state.challenge;
    if (await command("settings", { challenge: enabled })) go(enabled ? "chaos" : "mission");
  };

  return <div className={`nx-app ${presentation ? "nx-presentation" : ""} ${presenting ? "nx-presenting" : ""} ${collapsed ? "nx-nav-collapsed" : ""}`}
    data-nexus-theme={theme} data-density={density}>
    <a className="nx-skip-link" href="#nx-main-content" onClick={event => { event.preventDefault(); document.getElementById("nx-main-content")?.focus({ preventScroll: true }); scrollPage(0); }}>Skip to content</a>
    <header className="nx-topbar">
      <button className="nx-icon-button nx-mobile-menu" aria-label="Toggle navigation" title="Show navigation" aria-expanded={navOpen} onClick={() => setNavOpen(!navOpen)}><LuMenu /></button>
      <button className="nx-brand" onClick={() => go("mission")} title="Mission Control"><span className="nx-brand-mark"><LuActivity /></span>
        <span><b>AutoOps <em>Nexus</em></b></span></button>
      <div className="nx-breadcrumb"><span title={state?.environment}>Local Operations</span><LuChevronRight /><strong>{activeScreen.label}</strong></div>
      <div className="nx-top-actions">
        {recordScreen && <Badge tone="amber" dot>Recorded replay</Badge>}
        <button className="nx-button nx-search-trigger" aria-label="Open command palette" title="Search pages and services (⌘/Ctrl+K)" onClick={() => setOverlay("commands")}>
          <LuSearch /><span>Search</span><kbd>⌘ K</kbd></button>
        <span className={`nx-connection ${connection}`} role="status" title={connection === "live" ? "Local event stream connected" : "Local connection unavailable"}>
          <i className={`nx-dot ${connection === "live" ? "green" : "amber"}`} /><span>{connection === "live" ? "Connected" : connection === "connecting" ? "Connecting" : "Offline"}</span>
        </span>
        <span className="nx-mode" title={state?.mode === "local" ? "Live local lab" : "Rule-based offline lab"}>{state?.mode === "local" ? "Live local" : "Offline rules"}</span>
        <button className="nx-icon-button nx-notification-trigger" aria-label="Notifications" title="Recent notifications" onClick={() => { setOverlay("notifications"); setSeen(notificationKey); }}>
          <LuBell />{notificationKey && notificationKey !== seen && <i />}
        </button>
        <button className="nx-icon-button nx-settings-trigger" aria-label="Display settings" title="Display settings" onClick={() => setOverlay("settings")}><LuSettings2 /></button>
        <button className="nx-icon-button nx-theme-trigger" aria-label={`Switch to ${opposite === "light" ? "Ivory & Espresso" : "Nexus Dark"}`}
          title={`${themeLabel} · switch appearance`} onClick={() => setPreference(opposite)}><ThemeIcon key={theme} /></button>
        <button className="nx-icon-button nx-presentation-trigger" aria-label={presenting ? "Exit presentation fullscreen" : "Presentation fullscreen"}
          title={presenting ? "Exit presentation" : "Presentation fullscreen"} onClick={toggleFullscreen}><LuMaximize /></button>
        <button className={`nx-button nx-stop ${state?.stopped ? "stopped" : ""}`} disabled={!state || state.stopped || connection === "disconnected"}
          aria-label="Emergency stop" title="Stop any in-flight repair and disable execution" onClick={() => command("stop")}><LuShieldOff /><span>{state?.stopped ? "Stopped" : "Emergency stop"}</span></button>
      </div>
    </header>
    {navOpen && <button className="nx-mobile-scrim" aria-label="Close navigation" onClick={() => setNavOpen(false)} />}
    <aside className={`nx-sidebar ${navOpen ? "nx-nav-open" : ""}`}>
      <div className="nx-workspace">
        <span className="nx-workspace-icon"><LuRadio /></span><span><strong>Local Operations</strong><small>{state?.environment ?? "Connecting…"}</small></span>
        <button className="nx-icon-button nx-collapse" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => setCollapsed(!collapsed)}>{collapsed ? <LuPanelLeftOpen /> : <LuPanelLeftClose />}</button>
      </div>
      <nav aria-label="Nexus navigation">{groups.map(group => <div className="nx-nav-group" key={group.label}>
        <div className="nx-nav-label">{group.label}</div>{group.links.map(({ id, icon: Icon, label }) =>
          <button type="button" key={id} title={label} aria-label={label} className={screen === id ? "nx-nav-active" : ""} aria-current={screen === id ? "page" : undefined}
            onClick={() => go(id)}><Icon /><span>{label}</span></button>)}
      </div>)}</nav>
      <div className="nx-sidebar-foot">
        <button className={state?.challenge ? "nx-button nx-challenge on" : "nx-button nx-challenge"} disabled={!state || locked} onClick={judge}
          aria-label="Judge Challenge" title="Judge Challenge"><LuZap /><span>Judge Challenge</span>{state?.challenge && <i />}</button>
        <div title={connection === "live" ? "Local event stream" : "Connecting to local lab"}><span className={`nx-dot ${connection === "live" ? "green" : "amber"}`} /><span>{connection === "live" ? "Local event stream" : "Connecting to local lab"}</span></div>
      </div>
    </aside>
    <div className="nx-main">
      {presenting && <div className="nx-presentation-bar">
        {["mission", "chaos", "incident", "parallel", "approval", "time"].map(id => {
          const item = screens.find(entry => entry.id === id)!;
          return <button key={id} className="nx-button nx-small" aria-pressed={screen === id} onClick={() => go(id)}>{item.label}</button>;
        })}
        <button className="nx-button nx-small" disabled={!state || locked} onClick={judge}><LuZap /> Judge Challenge</button>
        <button className="nx-button nx-small" disabled={!state || locked} onClick={() => command("reset")}><LuRotateCcw /> Reset demo</button>
      </div>}
      <main className="nx-content" id="nx-main-content" tabIndex={-1}>
        {state && connection === "disconnected" && <div className="nx-alert alert-amber" role="status"><LuRadio /> Connection interrupted. Displaying the last received snapshot.</div>}
        {showError && <div className="nx-alert" role="alert"><LuCircleAlert />{showError}<button className="nx-inline" onClick={() => setError(null)} disabled={!error}>Dismiss</button></div>}
        {state?.stopped && <div className="nx-alert alert-amber"><LuShieldOff /> The execution gate is stopped.
          <button className="nx-inline" disabled={locked} onClick={() => command("reset")}>Restore baseline</button></div>}
        {!state && (connection === "disconnected" ? <section className="nx-panel">
          <Empty title="Local lab unavailable" action={<NextAction onClick={() => { setConnection("connecting"); setRetry(value => value + 1); }}>Reconnect</NextAction>}>
            Start the local workload with <code>./autoops_ai/nexus.sh</code>, then reconnect.
          </Empty>
        </section> : <div className="nx-loading" aria-label="Loading local telemetry"><div /><div /><div /></div>)}
        {state && <div className="nx-screen" key={screen}>
          {screen === "mission" && <Mission state={state} go={go} service={service} />}
          {screen === "chaos" && <Chaos state={state} command={command} locked={locked} go={go} initialScenario={scenario} />}
          {screen === "incident" && <Intelligence state={state} command={command} locked={locked} go={go} rebind={plan => { setExternalPlan(plan); go("debugger"); }} />}
          {screen === "observatory" && <Observatory state={state} go={go} />}
          {(screen === "debugger" || screen === "compiler") && <Debugger compiler={screen === "compiler"} state={state} command={command} locked={locked} go={go} external={externalPlan}
            clearExternal={() => setExternalPlan(null)} />}
          {screen === "parallel" && <ParallelLab state={state} command={command} locked={locked} go={go} />}
          {screen === "approval" && <ApprovalCentre state={state} command={command} locked={locked} go={go} openReplay={openReplay} />}
          {screen === "time" && <TimeMachine state={state} selected={recordId} initialSequence={seek} select={setRecordId} />}
          {screen === "copilot" && <Copilot state={state} openReplay={openReplay} />}
          {screen === "memory" && <RecoveryMemory state={state} openReplay={openReplay} />}
          {screen === "analytics" && <Analytics state={state} openReplay={openReplay} />}
        </div>}
        {state && <footer className="nx-footer"><span>AutoOps Nexus <b>·</b> Diagnose. Simulate. Verify. Approve. Recover.</span>
          <span><LuRotateCcw /> {incident?.id ?? state.environment}</span></footer>}
      </main>
    </div>
    {toast && <div className={`nx-toast tone-${toast.tone}`} role="status">
      {toast.tone === "green" ? <LuCircleCheck /> : <LuCircleAlert />}<span>{toast.message}</span>
      <button className="nx-icon-button" title="Dismiss notification" aria-label="Dismiss notification" onClick={() => setToast(null)}><LuX /></button>
    </div>}
    {overlay === "commands" && <CommandPalette items={palette} close={closeOverlay} />}
    {overlay === "notifications" && <Dialog name="Notifications" close={closeOverlay}>
      <PanelTitle title="Notifications" subtitle="Recent events from the current incident" icon={<LuBell />}>
        <button className="nx-icon-button" aria-label="Close notifications" title="Close notifications" onClick={closeOverlay}><LuX /></button>
      </PanelTitle>
      <Events rows={(incident?.events ?? []).slice(-8).reverse()} select={row => {
        if (incident) { closeOverlay(); openReplay(incident.id, row.sequence); }
      }} />
    </Dialog>}
    {overlay === "settings" && <Dialog name="Display settings" close={closeOverlay}>
      <PanelTitle title="Display settings" icon={<LuSettings2 />}>
        <button className="nx-icon-button" aria-label="Close settings" title="Close settings" onClick={closeOverlay}><LuX /></button>
      </PanelTitle>
      <div className="nx-panel-body nx-form-stack">
        <label className="nx-field">Appearance<select aria-label="Appearance" value={preference}
          onChange={event => setPreference(event.target.value as NexusPreference)}>
          <option value="dark">Nexus Dark</option><option value="light">Ivory &amp; Espresso</option><option value="system">System appearance</option>
        </select></label>
        <label className="nx-field">Interface density<select aria-label="Interface density" value={density}
          onChange={event => setDensity(event.target.value === "compact" ? "compact" : "comfortable")}>
          <option value="comfortable">Comfortable</option><option value="compact">Compact</option>
        </select></label>
        <label className="nx-field">Lab inference mode<select aria-label="Lab inference mode" value={state?.mode ?? "offline"} disabled={locked || !state?.model_available}
          onChange={event => command("settings", { mode: event.target.value })}>
          <option value="offline">Rule-based offline lab</option><option value="local">Live local lab</option>
        </select></label>
        <div className="nx-key-value"><span>Workspace</span><code>{state?.environment ?? "Connecting…"}</code></div>
      </div>
    </Dialog>}
  </div>;
}
