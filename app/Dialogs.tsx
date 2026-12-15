"use client";

import {useEffect,useRef,useState,type ReactNode} from "react";
import {AlertCircle,History,Minus,Moon,Plus,Settings2,Sun,Trash2,X} from "lucide-react";
import {languages, type Language} from "../lib/languages";
import {LangIcon} from "./LanguagePicker";
import type {Preferences} from "./CodeEditor";
import {plain, type Run} from "./client";

function Dialog({icon,title,children,close}: {icon:ReactNode;title:string;children:ReactNode;close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=dialog.current;
    el?.showModal();
    return ()=>el?.close();
  },[]);
  return <dialog ref={dialog} aria-labelledby="dialog-title" onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===dialog.current)close()}}>
    <div className="dialog-content">
      <div className="dialog-title">
        {icon}<h2 id="dialog-title">{title}</h2>
        <button type="button" className="icon-button close" onClick={close} aria-label="Close dialog"><X/></button>
      </div>
      {children}
    </div>
  </dialog>;
}

function Toggle({checked,label,toggle}:{checked:boolean;label:string;toggle:()=>void}){
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={toggle} className="switch"><span/></button>
}

export function SettingsDialog({prefs,change,close}:{prefs: Preferences;change:(p:Preferences)=>void;close:()=>void}) {
  function update(values:Partial<Preferences>){change({...prefs,...values})}
  return <Dialog icon={<Settings2/>} title="Editor settings" close={close}>
    <div className="option"><span>Theme</span><div className="segments">
      <button aria-pressed={!prefs.light} onClick={()=>update({light:false})}><Moon size={14}/>Dark</button>
      <button aria-pressed={prefs.light} onClick={()=>update({light:true})}><Sun size={14}/>Light</button>
    </div></div>
    <div className="option"><span>Font size</span><div className="stepper">
      <button aria-label="Decrease font size" disabled={prefs.fontSize<=12} onClick={()=>update({fontSize:prefs.fontSize-1})}><Minus size={15}/></button>
      <span>{prefs.fontSize} px</span>
      <button aria-label="Increase font size" disabled={prefs.fontSize>=26} onClick={()=>update({fontSize:prefs.fontSize+1})}><Plus size={15}/></button>
    </div></div>
    <div className="option"><span>Indentation</span><div className="segments">
      {[2,4,8].map(n=><button key={n} aria-pressed={prefs.tabSize===n} onClick={()=>update({tabSize:n})}>{n} spaces</button>)}
    </div></div>
    <div className="option"><span>Line numbers</span><Toggle label="Line numbers" checked={prefs.lineNumbers} toggle={()=>update({lineNumbers:!prefs.lineNumbers})}/></div>
    <div className="option"><span>Word wrap</span><Toggle label="Word wrap" checked={prefs.wrap} toggle={()=>update({wrap:!prefs.wrap})}/></div>
    <div className="actions"><button className="primary" onClick={close}>Done</button></div>
  </Dialog>
}

export function ResetDialog({language,close,reset}: {language:Language;close:()=>void;reset:()=>void}) {
  return <Dialog icon={<AlertCircle/>} title="Reset example?" close={close}>
    <p>This will replace your {languages[language].name} code and input with the original example and clear the output.</p>
    <div className="actions"><button className="neutral-button" onClick={close}>Cancel</button>
      <button className="primary" onClick={reset}>Reset example</button></div>
  </Dialog>;
}

export function HistoryDialog({runs,restore,clear,close}:{
  runs:Run[];restore:(run:Run)=>void;clear:()=>void;close:()=>void
}) {
  const [selected,choose]=useState<Run>();
  const [confirm,setConfirm]=useState(false);
  return <Dialog icon={<History/>} title="Run history" close={close}>
    {runs.length===0?<div className="no-runs">
      <History size={32}/><strong>No runs yet</strong><p>Your last 20 runs will appear here on this device.</p>
    </div>:selected?<div className="history-detail">
      <div><LangIcon language={selected.language}/>{languages[selected.language].name}<time>{new Date(selected.date).toLocaleString()}</time></div>
      <h3>Source</h3><pre>{selected.script}</pre>
      {selected.stdin && <><h3>Input</h3><pre>{selected.stdin}</pre></>}
      <h3>Output</h3><pre>{plain(selected.result) || "No output"}</pre>
      <p>Restoring replaces your current {languages[selected.language].name} draft.</p>
      <div className="actions"><button className="neutral-button" onClick={()=>choose(undefined)}>Back</button>
        <button className="primary" onClick={()=>restore(selected)}>Restore run</button></div>
    </div>:confirm?<><p>Clear all runs saved on this device? Your editor drafts will stay in place.</p>
      <div className="actions"><button className="neutral-button" onClick={()=>setConfirm(false)}>Cancel</button>
        <button className="danger" onClick={()=>{clear();setConfirm(false)}}>Clear history</button></div></>:<>
      <p>Up to 20 recent runs are saved on this device.</p>
      <div className="history-list">{runs.map(run=><button key={run.date} onClick={()=>choose(run)}>
        <LangIcon language={run.language}/><span><strong>{languages[run.language].name}</strong>
        <code>{run.script.trim().split("\n")[0]}</code></span>
        <time>{new Date(run.date).toLocaleDateString()}<br/>{new Date(run.date).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</time>
      </button>)}</div>
      <div className="actions"><button className="neutral-button" onClick={()=>setConfirm(true)}><Trash2 size={15}/>Clear history</button></div>
    </>}
  </Dialog>
}

