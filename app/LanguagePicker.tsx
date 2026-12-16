"use client";

import {useState, useEffect, useRef} from "react";
import {Check, ChevronDown} from "lucide-react";
import {languages, type Language} from "../lib/languages";

export function LangIcon({language}:{language:Language}) {
  const lang=languages[language];
  if(language==="python3")return <svg viewBox="0 0 110 110" aria-hidden className="lang-logo">
    <path fill="#4799d3" d="M55 2C29 2 30 13 30 13v12h26v4H19S2 27 2 55s15 26 15 26h10V67c0-13 11-15 17-15h25s12 0 12-12V17S84 2 55 2Z"/>
    <path fill="#ffcf43" d="M55 108c26 0 25-11 25-11V85H54v-4h37s17 2 17-26-15-26-15-26H83v14c0 13-11 15-17 15H41s-12 0-12 12v23s-3 15 26 15Z"/>
    <g fill="#fff"><circle cx="42" cy="15" r="4"/><circle cx="68" cy="95" r="4"/></g>
  </svg>;
  return <span aria-hidden className="lang-mark" style={{backgroundColor:lang.color,fontSize:lang.mark.length>2?10:12}}>{lang.mark}</span>;
}

export function LanguagePicker({language,change,locked,showVersions}: {
  language:Language;change:(l: Language)=>void;locked:boolean;showVersions:boolean
}) {
  const [open,setOpen]=useState(false);
  const container=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const list=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!open) return;
    const away = (e:PointerEvent) => {if (!container.current?.contains(e.target as Node)) setOpen(false)};
    const key = (e:KeyboardEvent) => {
      if(e.key==="Escape"){setOpen(false);trigger.current?.focus();e.stopPropagation();}
      if(!list.current)return;
      const items = [...list.current.querySelectorAll("button")];
      const index=items.findIndex(x=>x===document.activeElement);
      if(e.key==="ArrowDown"||e.key==="ArrowUp") {
        e.preventDefault();
        const next=e.key==="ArrowDown" ? (index+1)%items.length : (index<=0?items.length-1:index-1);
        items[next]?.focus();
      }
    };
    window.addEventListener("pointerdown",away);
    window.addEventListener("keydown",key,true);
    return ()=>{window.removeEventListener("pointerdown",away);window.removeEventListener("keydown",key,true)};
  },[open]);
  return <div className="lang-picker" ref={container} onBlur={e=>{
    if(e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
  }}>
    <button className="picker-button" disabled={locked} ref={trigger} aria-haspopup="menu" aria-expanded={open}
      title="Change programming language" onClick={()=>setOpen(!open)}>
      <LangIcon language={language}/><span>{languages[language].name}</span><ChevronDown size={16} className="caret"/>
    </button>
    {open && !locked && <div role="menu" aria-label="Programming languages" className="popover lang-menu" ref={list}>
      {(Object.keys(languages) as Language[]).map(key=>{
        const item=languages[key];
        return <button aria-checked={language===key} role="menuitemradio" onClick={()=>{change(key);setOpen(false);trigger.current?.focus()}} key={key}>
          <LangIcon language={key}/><span>{item.name}</span><span className="version">{showVersions && item.version}</span>
          {language===key?<Check size={16}/>:<i/>}
        </button>
      })}
    </div>}
  </div>;
}

