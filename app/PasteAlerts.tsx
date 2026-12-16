"use client";

import { useEffect, useRef, useState } from "react";
import { ClipboardPaste, X } from "lucide-react";
import { languages } from "../lib/languages";
import type { PasteAlert } from "../lib/paste";
import { api, ApiError } from "./client";

const time = new Intl.DateTimeFormat(undefined, {
  month:"short", day:"numeric", hour:"numeric", minute:"2-digit", second:"2-digit",
});

export function PasteAlerts() {
  const [alerts, setAlerts] = useState<PasteAlert[]>([]);
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState("");
  const [failure, setFailure] = useState("");
  const revision = useRef(0);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    let timer: number;
    async function poll() {
      const version = revision.current;
      try {
        const data = await api<{alerts:PasteAlert[]}>("paste-alerts", "GET", undefined, signal);
        if (signal.aborted) return;
        if (revision.current === version) setAlerts(data.alerts);
        setOffline(false);
      } catch (err) {
        if (signal.aborted || (err instanceof ApiError && err.status === 401)) return;
        setOffline(true);
      }
      timer = window.setTimeout(poll, 3000);
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, []);

  const newest = alerts[0]?.id;
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [newest]);

  async function dismiss(id: string) {
    setPending(id);
    setFailure("");
    try {
      await api("paste-alerts", "DELETE", {id});
      // Ignore polls started before this dismissal.
      revision.current++;
      setAlerts(items => items.filter(item => item.id !== id));
    } catch {
      setFailure("Could not dismiss the alert. Try again.");
    } finally {
      setPending("");
    }
  }

  if (!alerts.length && !offline) return null;
  return <aside className="paste-alerts" aria-label="Paste alerts">
    <div className="paste-title"><ClipboardPaste size={17}/>Paste alerts ({alerts.length})</div>
    {offline && <p role="status">Could not refresh paste alerts. Retrying…</p>}
    {failure && <p role="alert">{failure}</p>}
    <div className="paste-list" ref={list} aria-live="polite" aria-relevant="additions">
      {alerts.map(item => <article key={item.id}>
        <div>
          <p><strong>{item.name}</strong> pasted <strong>{item.percent}%</strong> of the code
            in {languages[item.language].file} in one action.</p>
          <div className="paste-details">
            {item.occurrences > 1 && <span>{item.occurrences} pastes · Latest</span>}
            <time dateTime={item.receivedAt}>{time.format(new Date(item.receivedAt))}</time>
          </div>
        </div>
        <button className="icon-button" type="button" disabled={!!pending}
          aria-label={"Dismiss paste alert for " + item.name} title="Dismiss paste alert"
          onClick={() => void dismiss(item.id)}><X size={17}/></button>
      </article>)}
    </div>
  </aside>;
}
