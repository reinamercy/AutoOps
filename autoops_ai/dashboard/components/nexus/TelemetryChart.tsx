"use client";

import { useId, useState } from "react";
import type { Sample } from "./types";
import { formatTime } from "./ui";

const series = [
  { id: "gateway", name: "API Gateway", tone: "cyan" },
  { id: "sqlite", name: "Orders Database", tone: "violet" },
] as const;

export default function TelemetryChart({ samples, compact = false }: { samples: Sample[]; compact?: boolean }) {
  const gradient = useId();
  const [windowSize, setWindowSize] = useState(24);
  const [selectedAt, setSelectedAt] = useState<number | null>(null);
  const data = samples.slice(-windowSize);
  const selection = data.findIndex(sample => sample.at === selectedAt);
  const selected = selection < 0 ? data.length - 1 : selection;
  const peak = Math.max(1, ...data.flatMap(sample => series.map(item => sample.services[item.id]?.ms ?? 0)));
  const ceiling = Math.ceil(peak / (peak > 10 ? 5 : 1)) * (peak > 10 ? 5 : 1);
  const first = data[0];
  const last = data.at(-1);
  const focused = data[selected];
  const y = (value: number) => 104 - value / ceiling * 91;
  const x = (sample: Sample) => 43 + (sample.at - first.at) / Math.max(0.001, (last?.at ?? first.at) - first.at) * 580;

  return <div className={`nx-telemetry ${compact ? "compact" : ""}`}>
    <div className="nx-telemetry-toolbar">
      <div className="nx-legend">{series.map(item => <span className={`chart-${item.tone}`} key={item.id}><i />{item.name}</span>)}</div>
      <label className="nx-field"><span className="sr-only">Telemetry time range</span><select aria-label="Telemetry time range" value={windowSize}
        onChange={event => { setWindowSize(Number(event.target.value)); setSelectedAt(null); }}>
        <option value={12}>12 samples</option><option value={24}>24 samples</option><option value={40}>40 samples</option>
      </select></label>
    </div>
    {data.length < 2 ? <div className="nx-quiet">Waiting for the next probe cycle</div> : <>
      <svg viewBox="0 0 640 128" role="img" aria-label="Measured gateway and SQLite latency in milliseconds"
        className="nx-telemetry-svg" onPointerMove={event => {
          const rect = event.currentTarget.getBoundingClientRect();
          const px = (event.clientX - rect.left) / rect.width * 640;
          const closest = data.reduce((best, sample) => Math.abs(x(sample) - px) < Math.abs(x(best) - px) ? sample : best, data[0]);
          setSelectedAt(closest.at);
        }} onPointerLeave={() => setSelectedAt(null)}>
        <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="100%">
          <stop offset="0%" stopColor="var(--nx-cyan)" stopOpacity=".16" />
          <stop offset="100%" stopColor="var(--nx-cyan)" stopOpacity=".01" />
        </linearGradient></defs>
        {[0, ceiling / 2, ceiling].map(mark => <g key={mark}><line x1="43" x2="623" y1={y(mark)} y2={y(mark)} />
          <text x="5" y={y(mark) + 4}>{mark} ms</text></g>)}
        {series.map(item => {
          const points = data.filter(sample => sample.services[item.id]?.ms != null);
          if (!points.length) return null;
          const curve = points.map((sample, index) => `${index ? "L" : "M"}${x(sample)},${y(sample.services[item.id].ms!)}`).join(" ");
          return <g className={`chart-${item.tone}`} key={item.id}>
            {item.id === "gateway" && <path fill={`url(#${gradient})`} d={`${curve} L${x(points.at(-1)!)},104 L${x(points[0])},104 Z`} />}
            <path className="nx-telemetry-trace" d={curve} />
          </g>;
        })}
        {focused && <g><line className="nx-telemetry-marker" x1={x(focused)} x2={x(focused)} y1="10" y2="104" />
          {series.map(item => focused.services[item.id]?.ms != null && <circle key={item.id} className={`chart-${item.tone}`}
            cx={x(focused)} cy={y(focused.services[item.id].ms!)} r="3.5" />)}</g>}
      </svg>
      <div className="nx-chart-axis"><span>{formatTime(first.at)}</span><span>{last && formatTime(last.at)}</span></div>
      <div className="nx-telemetry-readout">
        <time>{formatTime(focused.at)}</time>
        {series.map(item => <span key={item.id}>{item.name} <strong>{focused.services[item.id]?.ms?.toFixed(2) ?? "—"} ms</strong></span>)}
        <label><span className="sr-only">Inspect probe sample</span><input aria-label="Inspect probe sample" type="range" min={0} max={data.length - 1}
          value={selected} onChange={event => setSelectedAt(data[Number(event.target.value)].at)} /></label>
      </div>
    </>}
  </div>;
}
