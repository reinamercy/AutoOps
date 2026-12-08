/** Smoke test for a dedicated local run and a Chrome DevTools endpoint. */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const origin = process.env.NEXUS_BROWSER_URL ?? "http://127.0.0.1:3001/nexus";
const endpoint = process.env.NEXUS_CHROME_URL ?? "http://127.0.0.1:9233";
const output = process.argv[2];
const pages = await (await fetch(endpoint + "/json/list")).json();
const page = pages.find(item => item.type === "page" && item.url === "about:blank") ?? pages.find(item => item.type === "page");
assert(page, "Open a dedicated Chrome tab.");
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});
let sequence = 0;
const responses = new Map();
const errors = [];
socket.addEventListener("message", event => {
  const data = JSON.parse(event.data);
  if (data.method === "Runtime.exceptionThrown") errors.push(data.params.exceptionDetails.exception?.description ?? data.params.exceptionDetails.text);
  if (!responses.has(data.id)) return;
  const { resolve, reject } = responses.get(data.id);
  responses.delete(data.id);
  if (data.error) reject(new Error(data.error.message));
  else resolve(data.result);
});

function send(method, params = {}) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    responses.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const data = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (data.exceptionDetails) throw new Error(data.exceptionDetails.exception?.description ?? data.exceptionDetails.text);
  return data.result.value;
}

async function until(expression, label, deadline = 16000) {
  const end = Date.now() + deadline;
  while (Date.now() < end) {
    if (await evaluate(expression)) return;
    await new Promise(resolve => setTimeout(resolve, 120));
  }
  const body = await evaluate('document.body?.innerText.slice(-3500) ?? ""');
  throw new Error(`Timed out waiting for ${label}\n${body}`);
}

async function clickText(text, scope = ".nx-content") {
  const lookup = `[...document.querySelectorAll(${JSON.stringify(scope)} + ' button')].find(el => el.innerText.trim() === ${JSON.stringify(text)})`;
  await until(`Boolean((${lookup}) && !(${lookup}).disabled)`, text);
  await evaluate(`(${lookup}).click()`);
}

async function clickLabel(name) {
  const selector = JSON.stringify(`button[aria-label="${name}"]`);
  await until(`Boolean(document.querySelector(${selector}) && !document.querySelector(${selector}).disabled)`, name);
  const { x, y } = await evaluate(`(() => {
    const el = document.querySelector(${selector});
    el.scrollIntoView({ block: 'center' });
    const rect = el.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  })()`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
}

async function hasText(text) {
  await until(`Boolean(document.body?.innerText.includes(${JSON.stringify(text)}))`, text);
}

async function navigate(label, heading = label) {
  if (await evaluate(`innerWidth <= 760 && document.querySelector('[aria-label="Toggle navigation"]').getAttribute('aria-expanded') !== 'true'`)) await clickLabel("Toggle navigation");
  const selector = JSON.stringify(`.nx-nav-group button[aria-label="${label}"]`);
  await until(`Boolean(document.querySelector(${selector}))`, label);
  await evaluate(`document.querySelector(${selector}).click()`);
  await until(`document.querySelector('h1')?.textContent === ${JSON.stringify(heading)}`, heading);
}

async function screenshot(name) {
  if (!output) return;
  await evaluate("window.scrollTo(0, 0)");
  await new Promise(resolve => setTimeout(resolve, 270));
  const result = await send("Page.captureScreenshot", { format: "png", fromSurface: true });
  await writeFile(join(output, name + ".png"), Buffer.from(result.data, "base64"));
}

async function theme(value) {
  if (await evaluate(`document.querySelector(".nx-app")?.dataset.nexusTheme === ${JSON.stringify(value)}`)) return;
  await clickLabel(value === "light" ? "Switch to Ivory & Espresso" : "Switch to Nexus Dark");
  await until(`document.querySelector(".nx-app")?.dataset.nexusTheme === ${JSON.stringify(value)}`, `theme ${value}`);
}

const layoutSweep = process.env.NEXUS_LAYOUT_SWEEP === "1";
const layoutPages = new Set(["mission-control", "chaos-laboratory", "incident-intelligence", "plan-debugger",
  "opsforge-compiler", "parallel-recovery", "approval-centre", "incident-time-machine",
  "agent-observatory", "incident-copilot", "research-analytics", "recovery-memory"]);

async function checkLayout(name) {
  const issues = await evaluate(`(() => {
    const problems = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) problems.push('page width exceeds viewport');
    const heading = document.querySelector('.nx-heading');
    const header = document.querySelector('.nx-topbar');
    if (heading && header && heading.getBoundingClientRect().top < header.getBoundingClientRect().bottom - 1) problems.push('heading under header');
    for (const graph of document.querySelectorAll('.nx-graph')) {
      const box = graph.getBoundingClientRect();
      for (const node of graph.querySelectorAll('.nx-node')) {
        const rect = node.getBoundingClientRect();
        const label = node.querySelector('strong');
        if (rect.left < box.left - 1 || rect.right > box.right + 1 || rect.top < box.top - 1 || rect.bottom > box.bottom + 1)
          problems.push('node outside fit: ' + label.textContent);
        if (label.scrollWidth > label.clientWidth + 1) problems.push('clipped label: ' + label.textContent);
      }
    }
    const grid = document.querySelector('.nx-branch-grid[data-branches="4"]');
    if (grid) {
      const columns = new Set([...grid.children].map(item => Math.round(item.getBoundingClientRect().left))).size;
      const width = grid.getBoundingClientRect().width;
      if (columns !== (width >= 1320 ? 4 : width > 585 ? 2 : 1)) problems.push('found ' + columns + ' recovery columns at ' + width);
    }
    return problems;
  })()`);
  assert.deepEqual(issues, [], name);
}

async function themesScreenshot(name) {
  const sweep = layoutSweep && layoutPages.has(name);
  const sizes = sweep ? [[1280, 800], [1440, 900], [1512, 982], [1920, 1080]] : [null];
  for (const size of sizes) {
    if (size) await viewport(...size);
    for (const [preference, prefix] of [["dark", "dark"], ["light", "ivory"]]) {
      await theme(preference);
      await evaluate("window.scrollTo(0, 0); document.querySelector('.nx-app').scrollTop = 0");
      await new Promise(resolve => setTimeout(resolve, 145));
      const filename = `${prefix}-${name}${size ? "-" + size.join("x") : ""}`;
      await checkLayout(filename);
      await screenshot(filename);
    }
  }
  if (sweep) await viewport(1440, 900);
  await theme("dark");
}

async function enterText(label, value) {
  await until(`Boolean(document.querySelector('input[aria-label="' + ${JSON.stringify(label)} + '"]'))`, label);
  await evaluate(`(() => {
    const field = document.querySelector('input[aria-label="' + ${JSON.stringify(label)} + '"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, ${JSON.stringify(value)});
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
  })()`);
}

async function key(key, modifiers = 0) {
  const codes = { Escape: 27, Enter: 13, ArrowDown: 40, k: 75 };
  const details = { key, code: key === "k" ? "KeyK" : key, modifiers, windowsVirtualKeyCode: codes[key] ?? 0 };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...details });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...details });
}

async function chooseScenario(id) {
  await until(`Boolean(document.querySelector('.nx-scenario input[value="${id}"]'))`, `scenario ${id}`);
  await evaluate(`document.querySelector('.nx-scenario input[value="${id}"]').click()`);
}

async function assertThemeContrast() {
  const issues = await evaluate(`(() => {
    const css = getComputedStyle(document.querySelector('.nx-app'));
    const light = hex => {
      const raw = hex.trim().slice(1);
      const channels = raw.match(/../g).map(value => parseInt(value, 16) / 255);
      return channels.map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
        .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
    };
    const pairs = [['text', 'panel'], ['muted', 'panel'], ['muted', 'sidebar'], ['primary-text', 'primary'],
      ['green', 'good-bg'], ['amber', 'alert-bg'], ['red', 'danger-bg'], ['cyan', 'info-bg'], ['code-key', 'input'], ['code-value', 'input']];
    return pairs.map(([fg, bg]) => {
      const [a, b] = [fg, bg].map(key => light(css.getPropertyValue('--nx-' + key)));
      return { fg, bg, contrast: (Math.max(a, b) + .05) / (Math.min(a, b) + .05) };
    }).filter(result => result.contrast < 4.5);
  })()`);
  assert.deepEqual(issues, [], "Core text and status surfaces must reach 4.5:1 contrast.");
}

async function setSelect(label, value) {
  await evaluate(`(() => {
    const el = [...document.querySelectorAll('select')].find(node => node.getAttribute('aria-label') === ${JSON.stringify(label)} ||
      node.closest('label')?.childNodes[0]?.textContent.trim() === ${JSON.stringify(label)});
    if (!el) throw new Error('Select missing');
    el.value = ${JSON.stringify(value)};
    if (!el.value) throw new Error('Option missing');
    el.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
}

async function viewport(width, height) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
}

try {
  if (output) await mkdir(output, { recursive: true });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await viewport(1440, 900);
  await send("Page.navigate", { url: origin });
  await hasText("Service Topology");
  await hasText("Local event stream");
  await navigate("Chaos Laboratory", await evaluate("Boolean(document.querySelector('.nx-challenge.on'))") ? "Judge Challenge" : "Chaos Laboratory");
  await clickText("Restore healthy baseline");
  await navigate("Mission Control");
  await until("document.querySelectorAll('.nx-metric svg.nx-spark').length >= 3", "live telemetry samples");
  assert(await evaluate("document.documentElement.scrollWidth <= innerWidth"), "Desktop layout overflows.");
  await assertThemeContrast();
  if (layoutSweep) {
    for (const [link, heading, name] of [
      ["Incident Intelligence", "Incident Intelligence", "incident"],
      ["Recovery Laboratory", "Parallel Recovery Laboratory", "recovery"],
      ["Incident Time Machine", "Incident Time Machine", "replay"],
      ["Plan Debugger", "Visual Plan Debugger", "debugger"],
      ["Approval Centre", "Human Approval Centre", "approval"],
      ["Recovery Memory", "Recovery Memory", "memory"],
    ]) {
      await navigate(link, heading);
      await themesScreenshot(`empty-${name}`);
    }
    await navigate("Mission Control");
  }
  await theme("light");
  await assertThemeContrast();
  await until("document.cookie.includes('nexus-theme=light')", "theme persisted");
  await send("Page.reload");
  await until("document.querySelector('.nx-app')?.dataset.nexusTheme === 'light'", "persisted light theme after reload");
  assert(await evaluate("document.querySelector('meta[name=nexus-startup-theme]')?.content === 'light'"), "Server startup theme matches saved preference.");
  await hasText("Service Topology");
  await clickLabel("Display settings");
  await setSelect("Interface density", "compact");
  await until("document.querySelector('.nx-app').dataset.density === 'compact' && localStorage.getItem('autoops-nexus-density') === 'compact'", "compact preference");
  await setSelect("Appearance", "system");
  await until("localStorage.getItem('autoops-nexus-theme') === 'system'", "system mode persisted");
  await clickLabel("Close settings");
  await send("Emulation.setEmulatedMedia", { media: "screen", features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await until("document.querySelector('.nx-app').dataset.nexusTheme === 'dark'", "system dark preference");
  await send("Emulation.setEmulatedMedia", { media: "screen", features: [{ name: "prefers-color-scheme", value: "light" }] });
  await send("Page.reload");
  await until("document.querySelector('.nx-app')?.dataset.nexusTheme === 'light' && matchMedia('(prefers-color-scheme: light)').matches", "system light preference");
  await theme("dark");
  await send("Emulation.setEmulatedMedia", { features: [] });
  assert(await evaluate("document.querySelector('.nx-app').dataset.density === 'compact'"), "Compact density persists after reload.");
  await clickLabel("Display settings");
  await setSelect("Interface density", "comfortable");
  await clickLabel("Close settings");
  await clickLabel("Collapse sidebar");
  await until("document.querySelector('.nx-app').classList.contains('nx-nav-collapsed') && document.querySelector('.nx-sidebar').offsetWidth <= 67", "collapsed rail");
  await clickLabel("Expand sidebar");
  await until("!document.querySelector('.nx-app').classList.contains('nx-nav-collapsed')", "expanded rail");
  await key("k", 2);
  await until("Boolean(document.querySelector('dialog.nx-command[open]'))", "keyboard command palette");
  await enterText("Search commands", "Orders Database");
  await key("ArrowDown");
  await key("Enter");
  await hasText("Focus dependencies");
  await clickLabel("Notifications");
  await until(`Boolean(document.querySelector('dialog[aria-label="Notifications"][open]'))`, "notifications");
  await key("Escape");
  await until("!document.querySelector('dialog[open]')", "dismissed notifications");
  await clickLabel("Open command palette");
  await enterText("Search commands", "Maintenance lock and database guard");
  await key("Enter");
  await until("document.querySelector('.nx-scenario input[value=lock_guard]')?.checked", "scenario selected by palette");
  await navigate("Mission Control");
  await setSelect("Telemetry time range", "12");
  await until(`Boolean(document.querySelector('.nx-telemetry-svg') && document.querySelector('input[aria-label="Inspect probe sample"]'))`, "chart range and sample inspection");
  await themesScreenshot("mission-control");

  await evaluate("[...document.querySelectorAll('.nx-node')].find(el => el.innerText.includes('Orders Database')).click()");
  await hasText("Focus dependencies");
  await clickText("Focus dependencies");
  await clickText("Show topology");
  await clickLabel("Zoom in");
  await clickLabel("Zoom out");
  await clickLabel("Reset graph view");
  await clickLabel("Fit topology to view");
  await evaluate(`(() => {
    const filter = document.querySelector('input[aria-label="Filter services"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(filter, 'Gateway');
    filter.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await hasText("1 service");
  await clickLabel("Fullscreen topology");
  await until("Boolean(document.fullscreenElement || document.querySelector('.nx-topology-expanded'))", "fullscreen topology");
  if (await evaluate("Boolean(document.fullscreenElement)")) await evaluate("document.exitFullscreen()");
  else await clickLabel("Fullscreen topology");

  if (!await evaluate("Boolean(document.querySelector('.nx-challenge.on'))")) await clickText("Judge Challenge", ".nx-sidebar");
  else await navigate("Chaos Laboratory", "Judge Challenge");
  await until("document.querySelector('h1')?.textContent === 'Judge Challenge'", "judge mode");
  await clickText("Restore healthy baseline");
  await clickText("Compound fault");
  await setSelect("Target workload", "sqlite");
  await chooseScenario("lock_guard");
  await clickText("Start experiment");
  await hasText("Challenge fixture");
  await themesScreenshot("chaos-laboratory");
  await clickText("Investigate incident");
  await hasText("Diagnostic Hypotheses");
  await clickText("Run probe");
  await hasText("binding observed");
  const witness = await evaluate(`(() => {
    const id = document.querySelector('.nx-matrix-row .nx-inline');
    id.closest('details').open = true;
    id.click();
    return id.textContent;
  })()`);
  await until(`document.querySelector('.nx-evidence-inspector .nx-panel-heading p')?.textContent.includes(${JSON.stringify(witness)})`, "selected witness in adjacent inspector");
  await evaluate("document.querySelector('.nx-matrix-row[open]').open = false");
  await themesScreenshot("incident-intelligence");
  if (layoutSweep) {
    await clickLabel("Display settings");
    await setSelect("Interface density", "compact");
    await clickLabel("Close settings");
    await themesScreenshot("incident-compact");
    await clickLabel("Display settings");
    await setSelect("Interface density", "comfortable");
    await clickLabel("Close settings");
  }
  await clickText("Run investigation");
  await hasText("Visual Plan Debugger");
  await clickLabel("Move action down");
  await clickText("Validate plan");
  await hasText("Apply suggested order");
  await themesScreenshot("plan-debugger");
  await clickText("Apply suggested order");
  await clickText("Validate plan");
  await hasText("OpsForge accepted this plan");
  await navigate("OpsForge Compiler");
  await hasText("OpsForge accepted this plan");
  await themesScreenshot("opsforge-compiler");
  await navigate("Plan Debugger", "Visual Plan Debugger");
  for (const tab of ["Dependency graph", "JSON", "Evidence map", "Mutation preview", "Actions"]) await clickText(tab);
  await clickText("Run in sandbox");
  await hasText("Comparison Matrix");
  await hasText("Open approval");
  await until("document.querySelector('.nx-branch-grid')?.dataset.branches === '5'", "manual judge branch");
  await clickText("Inspect branch");
  await until("Boolean(document.querySelector('dialog.nx-inspection-drawer[open]'))", "branch inspection drawer");
  await clickLabel("Close branch details");
  await clickText("Run branch comparison");
  await until("document.querySelector('.nx-branch-grid')?.dataset.branches === '4' && Boolean(document.querySelector('.nx-comparison'))", "four candidate branches");
  await hasText("Open approval");
  await themesScreenshot("parallel-recovery");
  await clickText("Open approval");
  await hasText("Candidate Authorization");
  await clickText("Approve candidate");
  await hasText("Exact plan approved");
  await themesScreenshot("approval-centre");
  await theme("light");
  await clickText("Execute approved repair");
  await hasText("Recovery Record");
  await themesScreenshot("verified-recovery");
  await hasText("Functional Verification");
  assert(await evaluate(`(async () => {
    const record = document.querySelector('a[href*="/record?"]');
    const report = document.querySelector('a[href*="/report?"]');
    const [evidence, markdown] = await Promise.all([fetch(record.href), fetch(report.href)]);
    const data = await evidence.json();
    return evidence.headers.get('content-disposition')?.includes('attachment') &&
      markdown.headers.get('content-disposition')?.includes('attachment') &&
      data.integrity && data.certificate_integrity && (await markdown.text()).includes('Result: verified');
  })()`), "Downloads must include the verified record and Markdown report.");
  await clickText("Replay incident");
  await hasText("Journal integrity verified");
  await clickText("Play");
  await clickText("Pause");
  await clickLabel("Next event");
  await clickLabel("Previous event");
  await setSelect("Playback speed", "2");
  await clickText("anomaly");
  await setSelect("Comparison starting state", "selected");
  await until("Boolean(document.querySelector('.nx-replay-compare tr[data-changed=true]'))", "changed functional checks");
  await clickText("recovered");
  await themesScreenshot("incident-time-machine");

  await navigate("Agent Observatory");
  await evaluate("[...document.querySelectorAll('.nx-observatory-list button')].find(el => el.innerText.includes('Functional verification')).click()");
  await hasText("independent controls passed");
  await themesScreenshot("agent-observatory");
  await navigate("Incident Copilot");
  await clickText("What does the oracle verify?");
  await hasText("Deterministic journal query");
  await themesScreenshot("incident-copilot");
  await navigate("Research Analytics", "Intelligence & Research Analytics");
  await hasText("Planner Outcomes");
  await clickText("Frozen ICISS research");
  await hasText("The frozen ICISS study records are held separately from this release.");
  await themesScreenshot("research-analytics");
  await clickText("Verified memory");
  await hasText("release maintenance lock");
  await navigate("Recovery Memory");
  await hasText("release maintenance lock");
  await themesScreenshot("recovery-memory");
  await navigate("Incident Time Machine");
  await hasText("Journal integrity verified");
  const oldOffset = await evaluate("window.scrollTo(0, 220); window.scrollY");
  await navigate("Mission Control");
  assert(await evaluate("window.scrollY === 0"), "Direct navigation should restore the top.");
  await evaluate("history.back()");
  await until("document.querySelector('h1')?.textContent === 'Incident Time Machine'", "history navigation");
  if (oldOffset > 0) await until(`Math.abs(window.scrollY - ${oldOffset}) <= 2`, "history scroll restoration");
  await navigate("Mission Control");
  for (const [w, h] of [[1920, 1080], [1280, 800]]) {
    await viewport(w, h);
    assert(await evaluate("document.documentElement.scrollWidth <= innerWidth"), `Desktop viewport overflow at ${w} × ${h}`);
    await themesScreenshot(`mission-control-${w}x${h}`);
    await clickLabel("Presentation fullscreen");
    await until("document.querySelector('.nx-app').classList.contains('nx-presenting')", "presentation layout");
    await themesScreenshot(`presentation-${w}x${h}`);
    if (await evaluate("Boolean(document.fullscreenElement)")) await evaluate("document.exitFullscreen()");
    else await clickLabel("Exit presentation fullscreen");
    await until("!document.querySelector('.nx-app').classList.contains('nx-presenting')", "exit presentation");
  }

  await viewport(390, 844);
  await navigate("Mission Control");
  assert(await evaluate("document.documentElement.scrollWidth <= innerWidth"), "Mobile layout overflows.");
  await until("Boolean(document.querySelector('.nx-graph.is-portrait'))", "portrait topology layout");
  assert(await evaluate(`[...document.querySelectorAll('.nx-node')].every(node => {
    const bounds = node.getBoundingClientRect();
    const label = node.querySelector('strong');
    return bounds.left >= 0 && bounds.right <= innerWidth && label.scrollWidth <= label.clientWidth;
  })`), "Portrait topology service nodes and labels must fit the viewport.");
  await themesScreenshot("mission-control-mobile");
  await send("Emulation.setEmulatedMedia", { media: "screen", features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await until("parseFloat(getComputedStyle(document.querySelector('.nx-screen')).animationDuration) < .001", "reduced-motion styling");
  await send("Emulation.setEmulatedMedia", { features: [] });
  await navigate("Chaos Laboratory", "Judge Challenge");
  await clickText("Restore healthy baseline");
  await clickText("Single fault");
  await setSelect("Target workload", "sqlite");
  await chooseScenario("ambiguous");
  await clickText("Start experiment");
  await clickText("Investigate incident");
  if (layoutSweep) await themesScreenshot("investigation-mobile");
  await clickText("Run investigation");
  await hasText("Visual Plan Debugger");
  await navigate("Recovery Laboratory", "Parallel Recovery Laboratory");
  await clickText("Run branch comparison");
  await hasText("Comparison Matrix");
  await until("!document.querySelector('.nx-alert.alert-cyan')", "abstaining comparison settled");
  if (layoutSweep) await themesScreenshot("recovery-mobile");
  assert(!await evaluate("document.querySelector('.nx-panel-actions')?.innerText.includes('Open approval')"));
  await navigate("Approval Centre", "Human Approval Centre");
  await hasText("No candidate eligible for approval");
  await clickLabel("Presentation fullscreen");
  await until("Boolean(document.fullscreenElement || document.querySelector('.nx-presentation'))", "presentation fullscreen");
  if (await evaluate("Boolean(document.fullscreenElement)")) await evaluate("document.exitFullscreen()");
  else await clickLabel("Exit presentation fullscreen");
  await evaluate("document.querySelector('.nx-stop').click()");
  await hasText("The execution gate is stopped");
  await clickText("Restore baseline");
  await until("!document.querySelector('.nx-stop').classList.contains('stopped')", "emergency stop reset");

  await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await until("document.body.innerText.includes('Connection interrupted')", "disconnected stream state", 52000);
  await send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await until("!document.body.innerText.includes('Connection interrupted')", "SSE reconnect");
  assert.deepEqual(errors, [], "Uncaught browser exceptions");
  console.log("Nexus browser checks passed in both themes, including density persistence, branch balance, replay, mobile topology, presentation and recovery.");
} finally {
  socket.close();
}
