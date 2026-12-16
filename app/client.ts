import type {Program, Result} from "../lib/languages";

export type Run = Program & {result:Result; date:number};
export class ApiError extends Error {
  constructor(public status:number, message:string){ super(message); }
}
export async function api<T>(route:"connection"|"execute"|"session"|"signup"|"students"|"help"|"paste-alerts",method:"GET"|"POST"|"DELETE",body?:object,signal?:AbortSignal):Promise<T>{
  const res=await fetch("/api/"+route,{
    method, signal, cache:"no-store", credentials:"same-origin",
    keepalive:route==="paste-alerts" && method==="POST",
    headers:{"Content-Type":"application/json","X-CompilerX":"1"},
    body:body?JSON.stringify(body):undefined,
  });
  const value=await res.json().catch(()=>null);
  if (res.status === 401 && (route !== "session" || method !== "POST")) {
    window.dispatchEvent(new Event("compilerx:expired"));
  }
  if(!value || !res.ok) throw new ApiError(res.status,(value as {error?:string} | null)?.error || "The server could not complete your request. Try again.");
  return value as T;
}
export function message(err:unknown) {
  return err instanceof ApiError ? err.message : "Could not reach the server. Check your internet connection and try again.";
}
export function plain(result:Result){
  return [result.output,result.stderr].filter(Boolean).join(result.output?.endsWith("\n")?"":"\n");
}
export function failed(result:Result) {
  return Number(result.exitCode??0)!==0 || Number(result.compilationStatus??0)!==0;
}
export function storeLocal(key:string, data:unknown) {
  try {localStorage.setItem("compilerx.v1."+key,JSON.stringify(data));return true;} catch {return false;}
}
export function loadLocal<T>(key:string, base:T):T {
  try {return JSON.parse(localStorage.getItem("compilerx.v1."+key) || "null") ?? base;} catch {return base;}
}


