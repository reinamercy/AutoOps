"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { LuArrowUpRight, LuSearch, LuX } from "react-icons/lu";

export function Dialog({ name, children, close, className = "" }: {
  name: string; children: ReactNode; close: () => void; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} className={`nx-dialog ${className}`} aria-label={name}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="nx-dialog-inner">{children}</div>
  </dialog>;
}

export type PaletteItem = { label: string; group: string; hint?: string; run: () => void };

export function CommandPalette({ items, close }: { items: PaletteItem[]; close: () => void }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const options = items.filter(item => `${item.label} ${item.group} ${item.hint ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  const run = (item: PaletteItem) => { close(); item.run(); };
  const index = Math.min(active, Math.max(0, options.length - 1));
  return <Dialog name="Command palette" close={close} className="nx-command">
    <div className="nx-command-input"><LuSearch aria-hidden="true" />
      <input aria-label="Search commands" placeholder="Search pages, services, or scenarios…" value={query}
        onChange={event => { setQuery(event.target.value); setActive(0); }}
        onKeyDown={event => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const next = (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % Math.max(1, options.length);
            setActive(next);
            document.getElementById(`nx-command-${next}`)?.scrollIntoView({ block: "nearest" });
          }
          if (event.key === "Enter" && options[index]) run(options[index]);
        }} />
      <button className="nx-icon-button" title="Close command palette" aria-label="Close command palette" onClick={close}><LuX /></button>
    </div>
    <div className="nx-command-results">
      {options.length ? options.map((item, i) => <button type="button" key={`${item.group}-${item.label}`} id={`nx-command-${i}`}
        data-highlighted={i === index} onMouseEnter={() => setActive(i)} onClick={() => run(item)}>
        <span><strong>{item.label}</strong>{item.hint && <small>{item.hint}</small>}</span><span>{item.group}<LuArrowUpRight /></span>
      </button>) : <div className="nx-quiet">No commands match your search.</div>}
    </div>
    <div className="nx-command-footer"><span><kbd>↑</kbd> <kbd>↓</kbd> Browse</span><span><kbd>Enter</kbd> Open</span><span><kbd>Esc</kbd> Close</span></div>
  </Dialog>;
}
