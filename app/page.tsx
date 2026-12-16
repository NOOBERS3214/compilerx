"use client";
import { StudentHelp } from "./Help";
import { PasteAlerts } from "./PasteAlerts";

import {useEffect,useRef,useState, type CSSProperties,type ReactNode,type PointerEvent as ReactPointerEvent} from "react";
import {
  AlertTriangle,Braces,Check,ChevronDown,ChevronUp,Clock3,Copy,Database,Download,
  FileCode2,History,Link2,LoaderCircle,LogIn,Maximize,Minimize,Play,RotateCcw,
  Settings,Square,Terminal,Trash2,LogOut,UsersRound,
} from "lucide-react";
import {HistoryDialog, ResetDialog, SettingsDialog} from "./Dialogs";
import {LanguagePicker} from "./LanguagePicker";
import {CodeEditor,type Preferences} from "./CodeEditor";
import {isLanguage,languages,type Draft,type Language,type Result} from "../lib/languages";
import {starter} from "../lib/examples";
import {api,failed,loadLocal,message,plain,storeLocal,type Run} from "./client";
import { Access, Brand } from "./Access";
import { Roster } from "./Roster";
import type { Account } from "../lib/accounts";
import type { PasteSize } from "../lib/paste";
import "./classroom.css";

const defaults:Preferences={fontSize:16,tabSize:4,lineNumbers:true,wrap:true,light:false};
type Modal="settings"|"history"|"reset"|null;
type Expanded="editor"|"output"|null;
type Workspace = {language:Language;drafts:Partial<Record<Language,Draft>>};
type Notice={text:string;bad?:boolean};

function Action({label,click,children,disabled,pressed}:{
  label:string;click:()=>void;children:ReactNode;disabled?:boolean;pressed?:boolean
}) {
  return <button type="button" className="icon-button" title={label} aria-label={label} onClick={click}
    aria-pressed={pressed} disabled={disabled}>{children}</button>
}

function Nothing({shortcut}:{shortcut:string}) {
  return <div className="empty-output">
    <div className="device-art" aria-hidden><img src="/terminal.svg" alt="" width="236" height="131" draggable={false}/></div>
    <h2>Ready to run</h2>
    <p className="desktop-hint">Press <kbd>{shortcut}</kbd> <span>+</span> <kbd>Enter</kbd> to run your code</p>
    <p className="mobile-hint">Tap Run code to see the output here.</p>
  </div>;
}

export default function Home() {
  const [account, setAccount] = useState<Account | null>();
  const [editor, setEditor] = useState(false);
  const [problem, setProblem] = useState("");

  function enter(user: Account | null) {
    setProblem("");
    setEditor(false);
    setAccount(user);
  }

  useEffect(() => {
    let current: AbortController;
    const check = async () => {
      current?.abort();
      const request = new AbortController();
      current = request;
      try {
        const result = await api<{account: Account | null}>("session", "GET", undefined, request.signal);
        if (request.signal.aborted) return;
        if (result.account?.id !== account?.id || account === undefined) enter(result.account);
        else setProblem("");
      } catch (err) {
        if (!request.signal.aborted) setProblem(message(err));
      }
    };
    const expired = () => enter(null);
    if (account === undefined) void check();
    window.addEventListener("focus", check);
    window.addEventListener("compilerx:expired", expired);
    return () => {
      current?.abort();
      window.removeEventListener("focus", check);
      window.removeEventListener("compilerx:expired", expired);
    };
  }, [account]);

  async function signOut() {
    try {
      await api("session", "DELETE");
      enter(null);
    } catch (err) {
      setProblem(message(err));
    }
  }

  if (account === undefined) return <main className="shell access-page">
    {problem ? <><p role="alert">{problem}</p>
      <button className="primary" onClick={() => location.reload()}>Retry</button></>
      : <LoaderCircle role="status" aria-label="Loading workspace" className="spin"/>}
  </main>;

  return <>
    {!account ? <Access enter={enter}/> :
      account.role === "admin" && !editor
        ? <Roster openEditor={() => setEditor(true)} signOut={signOut}/>
        : <Playground key={account.id} account={account} signOut={signOut} showRoster={() => setEditor(false)}/>}
    {problem && <button className="toast session-error" role="alert" onClick={() => setProblem("")}>{problem}</button>}
  </>;
}

function Playground({account, signOut, showRoster}: {
  account: Account; signOut: () => void; showRoster: () => void
}){
  const storage = account.id + ".";
  const [loaded,setLoaded]=useState(false);
  const [prefs,setPrefs]=useState(defaults);
  const [workspace,setWorkspace]=useState<Workspace>({language:account.language ?? "python3",drafts:{}});
  const [saved,setSaved]=useState(true);
  const [runs,setRuns]=useState<Run[]>([]);
  const [connected,setConnected]=useState(false);
  const [provider,setProvider]=useState<"Docker"|"JDoodle">("Docker");
  const [checking,setChecking]=useState(true);
  const [shortcut,setShortcut]=useState("Ctrl");
  const [modal,setModal]=useState<Modal>(null);
  const [expanded,expand]=useState<Expanded>(null);
  const [collapsed,collapse]=useState(false);
  const [position,setPosition]=useState([1,1]);
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState<Result|null>(null);
  const [problem,setProblem]=useState<string|null>(null);
  const [jsonView,showJson]=useState(false);
  const [notice,setNotice]=useState<Notice|null>(null);
  const [editorRatio,resizeEditor]=useState(59);
  const [inputRatio,resizeInput]=useState(32);
  const area=useRef<HTMLElement>(null);
  const io=useRef<HTMLDivElement>(null);
  const output=useRef<HTMLElement>(null);
  const activeRequest=useRef<AbortController|null>(null);
  const input=useRef<HTMLTextAreaElement>(null);
  const {language,drafts}=workspace;
  const draft=drafts[language]??starter(language);
  const {script,stdin}=draft;
  const lang=languages[language];
  const displayed=result?(jsonView?JSON.stringify(result,null,2):plain(result)):"";

  useEffect(()=>{
    const previous = loadLocal<Workspace | null>(storage+"workspace",null);
    if(previous && isLanguage(previous.language) && previous.drafts && typeof previous.drafts==="object"){
      setWorkspace(previous);
    }
    setRuns(loadLocal<Run[]>(storage+"runs",[]).filter(run=>run && isLanguage(run.language) && run.result).slice(0,20));
    setPrefs({...defaults,...loadLocal(storage+"prefs",{})});
    if(/Mac|iPhone|iPad/.test(navigator.platform)) setShortcut("⌘");
    const abort=new AbortController();
    let mounted=true;
    const timer=window.setTimeout(()=>abort.abort(),15000);
    api<{connected:boolean; provider:string}>("connection","GET",undefined,abort.signal)
      .then(data=>{
        if (!mounted) return;
        setProvider(data.provider === "jdoodle" ? "JDoodle" : "Docker");
        setConnected(data.connected);
      })
      .catch(()=>{if(mounted)setNotice({text:"Could not check the runner. Refresh to retry.",bad:true})})
      .finally(()=>{window.clearTimeout(timer);if(mounted)setChecking(false)});
    setLoaded(true);
    return ()=>{mounted=false;window.clearTimeout(timer);abort.abort();activeRequest.current?.abort()};
  },[storage]);
  useEffect(()=>{
    if(!loaded)return;
    const save=()=>{setSaved(storeLocal(storage+"workspace",workspace))};
    const timer=window.setTimeout(save,150);
    window.addEventListener("pagehide",save);
    return ()=>{window.clearTimeout(timer);window.removeEventListener("pagehide",save)};
  },[workspace,loaded,storage]);
  useEffect(()=>{if(loaded)storeLocal(storage+"prefs",prefs)},[prefs,loaded,storage]);
  useEffect(()=>{
    if(!notice)return;
    const timer=window.setTimeout(()=>setNotice(null),2700);
    return ()=>window.clearTimeout(timer);
  },[notice]);

  function notify(text:string,bad=false){setNotice({text,bad})}
  async function reportPaste(size:PasteSize) {
    try {
      await api("paste-alerts", "POST", {language, ...size});
      notify("Paste alert sent to your teacher.");
    } catch {
      notify("Could not send the paste alert. Your code is still in the editor.",true);
    }
  }
  function leaveEditor(navigate: () => void) {
    if (loaded) storeLocal(storage+"workspace",workspace);
    navigate();
  }
  function clearOutput(){setProblem(null);setResult(null);showJson(false)}
  function edit(changes:Partial<Draft>) {
    setWorkspace(prev=>({...prev,drafts:{...prev.drafts,[prev.language]:{...(prev.drafts[prev.language]??starter(prev.language)),...changes}}}));
  }
  function choose(language:Language){
    if(busy || language===workspace.language)return;
    setWorkspace(prev=>({...prev,language}));clearOutput();
    if(expanded==="output")expand(null);
  }
  function restore(run:Run) {
    setWorkspace(prev=>({language:run.language,drafts:{...prev.drafts,[run.language]:{script:run.script,stdin:run.stdin}}}));
    setResult(run.result);setProblem(null);showJson(false);setModal(null);expand(null);collapse(false);
    notify("Run restored");
  }
  async function copy(text:string,description:string) {
    try{await navigator.clipboard.writeText(text);notify(description+" copied")}
    catch {notify("Clipboard unavailable. Select the text and copy it manually.",true)}
  }
  function download(){
    const url=URL.createObjectURL(new Blob([script],{type:"text/plain;charset=utf-8"}));
    const link=document.createElement("a");
    link.download=lang.file;link.href=url;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function revealOutput(){
    if(expanded==="editor")expand(null);
    requestAnimationFrame(()=>{
      if(window.matchMedia("(max-width: 820px)").matches) {
        output.current?.scrollIntoView({behavior:"smooth",block:"nearest"});
      }
    });
  }
  async function run(){
    if(activeRequest.current || checking)return;
    if(!script.trim()){notify("Enter some code to run.",true);return}
    const controller=new AbortController();
    activeRequest.current=controller;
    const program={script,language,stdin};
    setBusy(true);clearOutput();revealOutput();
    try {
      const data=await api<Result>("execute","POST",program,controller.signal);
      if(controller.signal.aborted)return;
      setConnected(true);
      setResult(data);
      const recent=[{...program,date:Date.now(),result:data},...runs].slice(0,20);
      let buffer=0;
      const next=recent.filter(entry=>(buffer+=JSON.stringify(entry).length)<1400000);
      setRuns(next);
      if(!storeLocal(storage+"runs",next)||!next.length)notify("This run could not be saved in history.",true);
    } catch(err) {
      if(controller.signal.aborted) {
        setProblem("Stopped waiting for the result.");
      } else {
        setProblem(message(err));
      }
    } finally {activeRequest.current=null;setBusy(false)}
  }
  useEffect(()=>{
    function shortcut(e:KeyboardEvent){
      if(modal)return;
      if(!e.repeat&&(e.ctrlKey||e.metaKey)&&e.key==="Enter"){
        e.preventDefault();e.stopPropagation();void run();
      } else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"){
        e.preventDefault();e.stopPropagation();download();
      } else if(e.key==="Escape"&&expanded) expand(null);
    }
    window.addEventListener("keydown",shortcut,true);
    return ()=>window.removeEventListener("keydown",shortcut,true);
  });

  function maximize(pane:Exclude<Expanded,null>) {
    const isFull=expanded===pane;
    return <Action label={isFull?"Restore layout":"Expand "+pane} click={()=>expand(isFull?null:pane)}>{isFull?<Minimize/>:<Maximize/>}</Action>
  }
  function drag(e:ReactPointerEvent<HTMLDivElement>,row:boolean) {
    if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
    const rect=(row?io:area).current?.getBoundingClientRect();if(!rect)return;
    if(row) resizeInput(Math.min(68,Math.max(17,100*(e.clientY-rect.top)/rect.height)));
    else resizeEditor(Math.min(78,Math.max(26,100*(e.clientX-rect.left)/rect.width)));
  }

  return <div className={"shell"+(prefs.light?" light":"")} data-expanded={expanded??"none"}
    style={{"--left":editorRatio+"%","--top":inputRatio+"%","--code-size":prefs.fontSize+"px"} as CSSProperties}>
    <header className="app-header">
      <Brand/>
      <i className="separator brand-sep"/>
      <LanguagePicker language={language} change={choose} locked={busy} showVersions={provider==="JDoodle"}/>
      <div className="header-tools">
        {account.role === "admin" && <button className="to-roster" title="Students" aria-label="Students" onClick={()=>leaveEditor(showRoster)}><UsersRound/></button>}
        <button className="history" title="Run history" aria-label="Run history" onClick={()=>setModal("history")} disabled={busy}><History/><span>History</span></button>
        <Action label="Editor settings" click={()=>setModal("settings")}><Settings/></Action>
        <button className="sign-out" title={"Sign out of "+account.name} aria-label="Sign out" onClick={()=>leaveEditor(signOut)}><LogOut/></button>
        <i className="separator"/>
        <span className={"connect"+(connected?" connected":"")} role="status"
          title={checking?"Checking runner":provider+(connected?" ready":" unavailable")}>
          {checking?<LoaderCircle className="spin"/>:connected?<span className="status-dot"/>:<Link2/>}
          <span>{checking?"Checking":provider}</span>
        </span>
        <button className="run primary" disabled={checking} onClick={()=>busy?activeRequest.current?.abort():void run()}
          title={busy?"Stop waiting for output":"Run code ("+shortcut+" + Enter)"}>
          {busy?<Square fill="currentColor"/>:<Play fill="currentColor"/>}
          <span>{busy?"Stop":<>Run<span className="run-label"> code</span></>}</span>
        </button>
      </div>
    </header>
    {account.role === "student"
      ? <StudentHelp language={language} script={script} line={position[0]} output={busy ? "Running…" : problem || displayed} apply={script=>edit({script})}/>
      : <PasteAlerts/>}
    <main className="workspace" ref={area}>
      <section className="pane editor-pane" aria-label="Code editor">
        <div className="pane-header">
          <div className="pane-title file-title"><FileCode2/><h1>{lang.file}</h1></div>
          <div className="tools">
            <Action label="Reset example" click={()=>setModal("reset")} disabled={busy}><RotateCcw/></Action>
            <Action label="Copy code" click={()=>copy(script,"Code")} disabled={!script}><Copy/></Action>
            <Action label="Download file" click={download}><Download/></Action>
            <i className="separator"/>
            {maximize("editor")}
          </div>
        </div>
        <CodeEditor key={language} language={language} value={script} onChange={value=>edit({script:value})} prefs={prefs}
          onProgramPaste={account.role === "student" ? reportPaste : undefined}
          onCursor={(r,c)=>setPosition([r,c])}/>
        <div className="pane-footer editor-status">
          <span>Ln {position[0]}, Col {position[1]}</span>
          <button title="Change indentation" onClick={()=>setModal("settings")}>Spaces: {prefs.tabSize}</button>
          <span className="encoding">UTF-8</span>
          <span className="save-state">{saved?<><Check/>Saved locally</>:"Draft not saved"}</span>
        </div>
      </section>
      <div className="gutter vertical" aria-hidden onDoubleClick={()=>resizeEditor(59)} onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>drag(e,false)}/>
      <div className={"io-panes"+(collapsed?" collapsed":"")} ref={io}>
        <section className="pane input-pane" aria-label="Standard input">
          <div className="pane-header">
            <button className="pane-title" onClick={()=>collapse(!collapsed)} aria-expanded={!collapsed} aria-controls="stdin">
              <LogIn/><span>Input</span><span className="badge">stdin</span>
            </button>
            <div className="tools">
              <Action label="Clear input" click={()=>{edit({stdin:""});input.current?.focus()}}><Trash2/></Action>
              <Action label={collapsed?"Show input":"Collapse input"} click={()=>collapse(!collapsed)}>{collapsed?<ChevronDown/>:<ChevronUp/>}</Action>
            </div>
          </div>
          <textarea id="stdin" ref={input} value={stdin} autoCapitalize="off" aria-label="Program input" placeholder={language==="python3" && script===starter("python3").script ? "Enter a number or leave blank for 10" : "Enter input for your program…"} spellCheck={false}
            onChange={e=>edit({stdin:e.target.value})}/>
        </section>
        <div className="gutter horizontal" aria-hidden onDoubleClick={()=>resizeInput(32)} onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>drag(e,true)}/>
        <section className="pane output-pane" ref={output} aria-label="Execution output">
          <div className="pane-header">
            <div className="pane-title"><Terminal/><h2>Output</h2>
              {result&&<span className={"badge "+(failed(result)?"bad":"")}>{jsonView?"JSON":(failed(result)?"Error":"Finished")}</span>}
            </div>
            <div className="tools">
              {result&&<Action label={jsonView?"Show text output":"Show JSON response"} pressed={jsonView} click={()=>showJson(!jsonView)}><Braces/></Action>}
              <Action label="Copy output" click={()=>displayed?copy(displayed,"Output"):problem?copy(problem,"Message"):notify("Run code to generate output.")}><Copy/></Action>
              <Action label="Clear output" click={clearOutput} disabled={busy}><Trash2/></Action>
              <i className="separator"/>
              {maximize("output")}
            </div>
          </div>
          <div className="result" aria-live="polite" aria-busy={busy}>
            {busy?<div className="message-state"><LoaderCircle className="spin"/><h2>Running on {provider}…</h2></div>
             :problem?<div className="message-state"><AlertTriangle/><h2>Run interrupted</h2>
               <p>{problem}</p></div>
             :result?<pre className={failed(result)&&!jsonView?"error-text":""} tabIndex={0}>{displayed||<em>Program finished without output.</em>}</pre>
             :<Nothing shortcut={shortcut}/>}
          </div>
          <div className="pane-footer metrics">
            <span><Clock3/>CPU time <b>{result?.cpuTime!=null?result.cpuTime+" s":"—"}</b></span>
            <i className="separator"/><span><Database/>Memory <b>{result?.memory!=null?result.memory+" KB":"—"}</b></span>
          </div>
        </section>
      </div>
    </main>
    {modal==="settings"&&<SettingsDialog prefs={prefs} change={setPrefs} close={()=>setModal(null)}/>}
    {modal==="reset"&&<ResetDialog language={language} close={()=>setModal(null)} reset={()=>{edit(starter(language));clearOutput();setModal(null);notify("Example restored")}}/>}
    {modal==="history"&&<HistoryDialog runs={runs} restore={restore} clear={()=>{setRuns([]);storeLocal(storage+"runs",[])}} close={()=>setModal(null)}/>}
    {notice&&<div className="toast" role="status">{notice.bad?<AlertTriangle/>:<Check/>}{notice.text}</div>}
  </div>;
}


