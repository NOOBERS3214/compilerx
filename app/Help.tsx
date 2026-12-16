"use client";

import { useEffect, useRef, useState } from "react";
import { Hand, Radio, Check, X } from "lucide-react";
import { api, ApiError, message } from "./client";
import { PasteAlerts } from "./PasteAlerts";
import { languages } from "../lib/languages";
import type { Feedback, Snapshot, Ticket } from "../lib/help";

function send<T>(body: object, signal?: AbortSignal) {
  return api<T>("help","POST",body,signal);
}
function ended(error: unknown) {
  return error instanceof ApiError && [401,404,409].includes(error.status);
}
function disconnect(action: string, id: string) {
  void fetch("/api/help", {method:"POST", keepalive:true,
    headers:{"Content-Type":"application/json","X-CompilerX":"1"},
    body:JSON.stringify({action,id})}).catch(()=>{});
}

export function StudentHelp(props: Snapshot & {apply:(source:string)=>void}) {
  const latest = useRef(props);
  latest.current = props;
  const [id,setId] = useState("");
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState("");
  const [joined,setJoined] = useState(false);
  const [feedback,setFeedback] = useState<Feedback[]>([]);
  const [dismissing,setDismissing] = useState<string>();
  const [feedbackError,setFeedbackError] = useState("");
  const dismissed = useRef(new Set<string>());
  const [error,setError] = useState("");

  // Keep checking the student's inbox even after assistance has ended.
  useEffect(()=>{
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const data = await send<{feedback:Feedback[]}>({action:"feedback"},controller.signal);
        if (!controller.signal.aborted) {
          setFeedback(data.feedback.filter(item=>!dismissed.current.has(item.id)));
        }
      } catch (err) {
        if (controller.signal.aborted || (err instanceof ApiError && err.status === 401)) return;
        // Never clear visible feedback because of a temporary network failure.
      }
      if (!controller.signal.aborted) timer = window.setTimeout(poll,2000);
    }
    void poll();
    return ()=>{ controller.abort(); window.clearTimeout(timer); };
  },[]);

  async function dismiss(item:Feedback) {
    if (dismissing) return;
    setDismissing(item.id); setFeedbackError("");
    try {
      await send({action:"dismiss",id:item.id});
      dismissed.current.add(item.id);
      setFeedback(previous=>previous.filter(message=>message.id!==item.id));
    } catch (err) { setFeedbackError(message(err)); }
    finally { setDismissing(undefined); }
  }

  useEffect(()=>{
    if (!id) return;
    const controller = new AbortController();
    let timer: number;
    let sharing = false;
    async function tick() {
      try {
        const {language,script,line,output} = latest.current;
        if (sharing && script.length > 100000) {
          setError("Sharing stopped. Code exceeds 100,000 characters.");
          setId("");
          return;
        }
        const snapshot = sharing ? {language,script,line,output:output.length > 32000 ?
          output.slice(0,31970)+"\n[Output truncated]" : output} : {};
        const data = await send<{joined:boolean}>({action:"sync",id,...snapshot},controller.signal);
        if (controller.signal.aborted) return;
        const changed = sharing !== data.joined;
        sharing = data.joined;
        setJoined(sharing);
        setError("");
        setStatus(sharing ? "Teacher joined · Sharing code and output" : "Waiting for teacher");
        timer = window.setTimeout(tick, changed ? 0 : sharing ? 600 : 1500);
      } catch (err) {
        if (controller.signal.aborted) return;
        if (ended(err)) {
          setId(""); setJoined(false); setStatus("Assistance ended"); setError("");
          return;
        }
        setError("Connection interrupted. Retrying…");
        timer = window.setTimeout(tick,2000);
      }
    }
    const stop = () => disconnect("cancel",id);
    window.addEventListener("pagehide",stop);
    void tick();
    return () => {
      controller.abort(); window.clearTimeout(timer);
      window.removeEventListener("pagehide",stop); stop();
    };
  },[id]);

  async function toggle() {
    if (id) {
      setId(""); setJoined(false); setStatus("Sharing off"); setError("");
      return;
    }
    setBusy(true); setStatus(""); setError(""); setJoined(false);
    try {
      const data = await send<{id:string}>({action:"request"});
      setStatus("Waiting for teacher"); setId(data.id);
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }

  return <section className="help-strip" aria-label="Teacher assistance">
    <div className="help-row">
      <button className="help-button" disabled={busy} onClick={toggle}>
        {id && joined ? <Radio size={16}/> : <Hand size={16}/>}
        {id ? joined ? "Stop sharing" : "Cancel request" : busy ? "Requesting…" : "Ask teacher"}
      </button>
      <span role="status">{error || status || "Your teacher can view your code and output when they join."}</span>
      <span className="paste-disclosure">Your teacher gets an alert when you paste all or most of a program.</span>
    </div>
    {feedback.length > 0 && <aside className="help-feedback-popup" aria-label="Teacher feedback" aria-live="polite">
      {feedback.map(advice=>{
        const lines = props.script.split("\n");
        const matches = advice.language === props.language && lines[advice.line-1] === advice.original;
        return <article className="help-feedback-card" key={advice.id}>
          <div className="help-feedback-heading">
            <strong>Teacher feedback</strong>
            <button type="button" className="icon-button" aria-label="Dismiss feedback" title="Dismiss feedback"
              disabled={!!dismissing} onClick={()=>void dismiss(advice)}><X size={18}/></button>
          </div>
          <div className="help-advice">
            <strong>{languages[advice.language].file} · Line {advice.line}</strong>
            {advice.text && <p>{advice.text}</p>}
            {advice.replacement !== undefined && <>
              <pre>{advice.replacement || "(blank line)"}</pre>
              {matches ? <button className="help-button" onClick={()=>{
                lines[advice.line-1] = advice.replacement!;
                props.apply(lines.join("\n"));
              }}>Apply suggestion</button> : <span>Original line changed or file switched.</span>}
            </>}
          </div>
        </article>;
      })}
      {feedbackError && <p role="alert" className="form-error">{feedbackError}</p>}
    </aside>}
  </section>;
}

type Selection = {line:number; original:string; language:Snapshot["language"]};

export function TeacherHelp() {
  const [tickets,setTickets] = useState<Ticket[]>([]);
  const [active,setActive] = useState<Ticket>();
  const [snapshot,setSnapshot] = useState<Snapshot>();
  const [selection,select] = useState<Selection>();
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [pending,setPending] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(()=>{
    const controller = new AbortController();
    let timer: number;
    async function tick() {
      try {
        if (active) {
          const data = await send<{snapshot?:Snapshot}>({action:"view",id:active.id},controller.signal);
          if (!controller.signal.aborted) setSnapshot(data.snapshot);
        } else {
          const data = await send<{tickets:Ticket[]}>({action:"queue"},controller.signal);
          if (!controller.signal.aborted) setTickets(data.tickets);
        }
        if (!controller.signal.aborted) setError("");
      } catch (err) {
        if (controller.signal.aborted) return;
        setSnapshot(undefined); setTickets([]);
        if (active && ended(err)) {
          setActive(undefined); setNotice("Session ended."); return;
        }
        setError(message(err));
      }
      if (!controller.signal.aborted) timer = window.setTimeout(tick,active ? 650 : 2000);
    }
    const stop = () => { if (active) disconnect("leave",active.id); };
    if (active) dialog.current?.showModal();
    window.addEventListener("pagehide",stop);
    void tick();
    return ()=>{
      controller.abort(); window.clearTimeout(timer);
      window.removeEventListener("pagehide",stop); stop();
    };
  },[active]);

  async function act(action:string, ticket:Ticket, extra:object={}) {
    setPending(true); setNotice("");
    try {
      await send({action,id:ticket.id,...extra});
      if (action === "join") {
        setSnapshot(undefined); select(undefined); setActive(ticket);
      } else if (action === "advise") {
        setNotice("Sent to student."); select(undefined);
      } else {
        setActive(undefined); setSnapshot(undefined); setTickets([]);
        setNotice(action === "resolve" ? "Request resolved." : "Returned to queue.");
      }
    } catch (err) {
      setNotice(message(err));
      if (ended(err) && action !== "advise") setActive(undefined);
    } finally { setPending(false); }
  }

  return <section className="help-desk" aria-label="Live assistance">
    {!active && <PasteAlerts/>}
    <div className="help-row" aria-live="polite"><Hand size={18}/><strong>Help requests ({tickets.length})</strong>
      {!active && <span>{error || notice || (!tickets.length && "No one waiting")}</span>}
    </div>
    {tickets.map(ticket=><div className="help-row help-ticket" key={ticket.id}>
      <strong>{ticket.name}</strong>
      <span>{new Date(ticket.since).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</span>
      <button disabled={pending} className="help-button" onClick={()=>act("join",ticket)}>Join session</button>
    </div>)}
    {active && <dialog className="help-view" ref={dialog} aria-label={"Helping "+active.name}
      onCancel={e=>{e.preventDefault(); if (!pending) void act("leave",active);}}>
      <div className="help-row">
        <Radio size={18}/><strong>{active.name}</strong>
        <button className="help-button" disabled={pending} onClick={()=>act("leave",active)}>Leave</button>
        <button className="help-button" disabled={pending} onClick={()=>act("resolve",active)}><Check size={16}/>Resolve</button>
      </div>
      <div role="status">{error || notice || (!snapshot ? "Waiting for live code…" : "Select a line to send a hint or suggest a change.")}</div>
      <PasteAlerts/>
      {snapshot && <>
        <h3>{languages[snapshot.language].file} · Student on line {snapshot.line}</h3>
        <div className="help-source">
          {snapshot.script.split("\n").map((original,i)=><button key={i}
            className={selection?.line===i+1?"selected":snapshot.line===i+1?"current":""}
            onClick={()=>{select({line:i+1,original,language:snapshot.language});setNotice("");}}>
            <span>{i+1}</span>{original || " "}
          </button>)}
        </div>
        <h3>Output</h3><pre>{snapshot.output || "No output yet"}</pre>
        {selection && <form key={JSON.stringify(selection)} onSubmit={event=>{
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void act("advise",active,{...selection,text:form.get("hint"),
            replacement:form.has("suggest") ? form.get("replacement") : undefined});
        }}>
          <label>Hint for line {selection.line}<input name="hint" maxLength={500} placeholder="Explain what to check"/></label>
          <label><input type="checkbox" name="suggest"/> Include a suggested replacement</label>
          <input name="replacement" aria-label="Suggested line" maxLength={2000} defaultValue={selection.original}/>
          <button className="help-button" disabled={pending}>Send to student</button>
        </form>}
      </>}
    </dialog>}
  </section>;
}
