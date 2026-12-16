"use client";

import {useEffect, useRef, useState} from "react";
import type {Ace} from "ace-builds";
import {languages, type Language} from "../lib/languages";
import {measurePaste, type PasteSize} from "../lib/paste";

export type Preferences = {light:boolean; fontSize:number; tabSize:number; wrap:boolean; lineNumbers:boolean};
const loadMode = {
  python: () => import("ace-builds/src-noconflict/mode-python"),
  javascript: () => import("ace-builds/src-noconflict/mode-javascript"),
  typescript: () => import("ace-builds/src-noconflict/mode-typescript"),
  java: () => import("ace-builds/src-noconflict/mode-java"),
  c_cpp: () => import("ace-builds/src-noconflict/mode-c_cpp"),
  csharp: () => import("ace-builds/src-noconflict/mode-csharp"),
  golang: () => import("ace-builds/src-noconflict/mode-golang"),
  pascal: () => import("ace-builds/src-noconflict/mode-pascal"),
  php: () => import("ace-builds/src-noconflict/mode-php"),
  ruby: () => import("ace-builds/src-noconflict/mode-ruby"),
  rust: () => import("ace-builds/src-noconflict/mode-rust"),
};

function configure(editor: Ace.Editor, prefs: Preferences) {
  editor.setOptions({
    fontSize:prefs.fontSize, tabSize:prefs.tabSize, wrap:prefs.wrap,
    showGutter: prefs.lineNumbers, showLineNumbers: prefs.lineNumbers,
    fontFamily:'"JetBrains Mono", monospace', scrollPastEnd: 0.4, useSoftTabs:true,
    useWorker:false, showPrintMargin:false, showFoldWidgets:false, highlightActiveLine:true,
    highlightGutterLine:true, displayIndentGuides:true, animatedScroll:false,
    highlightSelectedWord:true, showInvisibles:false, enableMultiselect:true,
    enableKeyboardAccessibility:true,
  });
  editor.renderer.setPadding(window.innerWidth > 720 ? 20 : 12);
  editor.renderer.setScrollMargin(17, 20);
  editor.resize(true);
}

type Props = {
  language: Language;
  value: string;
  prefs: Preferences;
  onChange: (v:string)=>void;
  onProgramPaste?: (size:PasteSize)=>void;
  onCursor: (row:number,col:number)=>void;
};

export function CodeEditor(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const current = useRef<Ace.Editor | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const basicSelection = useRef("");
  const [status,setStatus] = useState<"pending"|"ready"|"basic">("pending");

  useEffect(()=>{
    let disposed = false;
    let observer: ResizeObserver | undefined;
    const launch = async () => {
      await import("ace-builds");
      const ace = (window as unknown as {ace: typeof import("ace-builds")}).ace;
      ace.config.set("basePath", "/");
      const mode = languages[latest.current.language].mode;
      await Promise.all([loadMode[mode](),import("ace-builds/src-noconflict/ext-searchbox")]);
      if(disposed || !host.current) return;
      const editor = ace.edit(host.current);
      current.current = editor;
      configure(editor, latest.current.prefs);
      editor.session.setMode("ace/mode/" + mode);
      editor.setValue(latest.current.value, -1);
      editor.session.setScrollTop(-17);
      const input = editor.textInput.getElement();
      input.setAttribute("aria-label","Source code");
      input.setAttribute("spellcheck","false");
      // Ace emits paste before it applies the edit. A replacement can produce
      // multiple change events, so measure once after the command completes.
      editor.on("paste",()=>{
        const report = latest.current.onProgramPaste;
        if (!report) return;
        const before = editor.getValue();
        const selected = editor.getSelectedText();
        queueMicrotask(()=>{
          if (disposed) return;
          const size = measurePaste(before, selected, editor.getValue());
          if (size) report(size);
        });
      });
      editor.session.on("change",()=>latest.current.onChange(editor.getValue()));
      const reportPosition = () => {
        const pos = editor.getCursorPosition();
        latest.current.onCursor(pos.row + 1, pos.column + 1);
      };
      reportPosition();
      editor.selection.on("changeCursor",reportPosition);
      observer = new ResizeObserver(()=>editor.resize());
      observer.observe(host.current);
      document.fonts.ready.then(()=>{
        if (!disposed) {
          editor.renderer.updateFontSize();
          editor.resize(true);
        }
      });
      setStatus("ready");
    };
    launch().catch(()=>{if(!disposed)setStatus("basic")});
    return ()=>{
      disposed = true;
      observer?.disconnect();
      current.current?.destroy();
      current.current = null;
    };
  },[]);

  useEffect(()=>{
    const editor = current.current;
    if(editor && props.value !== editor.getValue()){
      editor.setValue(props.value,-1);
      editor.session.setScrollTop(-17);
    }
  },[props.value]);
  useEffect(()=>{
    if(current.current) configure(current.current,props.prefs);
  },[props.prefs]);

  return <div className="source" style={{fontSize:props.prefs.fontSize}}>
    <div className="acehost" ref={host} hidden={status==="basic"}/>
    {status==="pending" && <pre className="initial-source" aria-hidden>{props.value}</pre>}
    {status==="basic" && <textarea className="basic-source" spellCheck={false} aria-label="Source code" value={props.value}
      onPaste={e=>{
        const {value,selectionStart,selectionEnd} = e.currentTarget;
        basicSelection.current = value.slice(selectionStart,selectionEnd);
      }}
      onChange={e=>{
        if (props.onProgramPaste && (e.nativeEvent as InputEvent).inputType === "insertFromPaste") {
          const size = measurePaste(props.value, basicSelection.current, e.currentTarget.value);
          if (size) props.onProgramPaste(size);
        }
        basicSelection.current = "";
        props.onChange(e.currentTarget.value);
      }} onSelect={e=>{
        const lines=e.currentTarget.value.slice(0,e.currentTarget.selectionStart).split("\n");
        props.onCursor(lines.length,lines[lines.length-1].length+1);
      }}/>}
  </div>;
}

