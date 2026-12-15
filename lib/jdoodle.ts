import {executionInput} from "./examples";
import {isLanguage, languages, type Result} from "./languages";

type Json = Record<string, unknown>;
type Credentials = {clientId: string; clientSecret: string};
const bytes = new TextEncoder();
const JD = "https://api.jdoodle.com/v1/execute";
class Problem extends Error {
  constructor(public status: number, message: string) { super(message); }
}
function json(value: unknown, status = 200) {
  return Response.json(value, {status, headers:{
    "Cache-Control":"no-store, private", "X-Content-Type-Options":"nosniff",
  }});
}

function record(x: unknown): x is Json {
  return !!x && typeof x === "object" && !Array.isArray(x);
}

async function bodyOf(req: Request, limit: number): Promise<Json> {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new Problem(415, "Send JSON to this endpoint.");
  }
  const tooBig = new Problem(413, "This request is too large. Shorten the code or input and try again.");
  if (Number(req.headers.get("content-length")) > limit) throw tooBig;
  const reader = req.body?.getReader();
  if (!reader) throw new Problem(400,"Missing request.");
  const decoder = new TextDecoder();
  let length = 0, text = "";
  for (;;) {
    const {value, done} = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) { void reader.cancel(); throw tooBig; }
    text += decoder.decode(value, {stream: true});
  }
  let data: unknown;
  try {data = JSON.parse(text + decoder.decode());} catch {}
  if (!record(data)) throw new Problem(400,"Invalid JSON request.");
  return data;
}

async function jdoodle(body: Json): Promise<Json> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(JD, {
      cache: "no-store",
      method: "POST", headers: {"Content-Type": "application/json", "Accept": "application/json"},
      body: JSON.stringify(body), redirect: "manual", signal: controller.signal,
    });
    // Manual mode prevents an upstream redirect from forwarding the credential-bearing POST.
    if (res.status >= 300 && res.status < 400) {
      throw new Problem(502,"JDoodle returned an unexpected redirect. The request was stopped.");
    }
    const data: unknown = await res.json().catch(() => null);
    const status = res.ok && record(data) ? Number(data.statusCode ?? 200) : res.status;
    if (status === 401 || status === 403) {
      throw new Problem(502, "JDoodle rejected the server connection. Ask the site owner to check the API settings.");
    }
    if (status === 429 || status === 402) {
      throw new Problem(429, "The JDoodle usage limit was reached. Try again later.");
    }
    if (!res.ok || !record(data) || status !== 200 || (data.error && typeof data.output !== "string")) {
      throw new Problem(502, "JDoodle could not process this request. Check your input and try again.");
    }
    return data;
  } catch (err) {
    if (err instanceof Problem) throw err;
    if (controller.signal.aborted) throw new Problem(504,"JDoodle took too long to respond. Check for missing input or an endless loop.");
    throw new Problem(502,"Could not reach JDoodle. Check the connection and try again.");
  } finally { clearTimeout(timer); }
}

function formatResult(data: Json, account: Credentials): Result {
  if (typeof data.output !== "string" && data.output !== null && typeof data.stderr !== "string") {
    throw new Problem(502,"JDoodle did not return program output. Please try again.");
  }
  // Only return documented result fields and diagnostics, never upstream headers or request data.
  const safe = (s: string) => s.replaceAll(account.clientSecret,"[redacted]").replaceAll(account.clientId,"[redacted]");
  const result: Result = {output: safe(typeof data.output === "string" ? data.output : ""), statusCode: 200};
  if (typeof data.stderr === "string") result.stderr = safe(data.stderr);
  for (const k of ["memory","cpuTime","exitCode","compilationStatus"] as const) {
    const v = data[k];
    if (typeof v === "number" || (typeof v === "string" && /^-?\d{1,16}(?:\.\d{1,16})?$/.test(v))) result[k] = v;
  }
  return result;
}

async function runProgram(payload: Json, account: Credentials) {
  const {language,script,stdin = ""} = payload;
  if (!isLanguage(language)) throw new Problem(400,"Choose a supported language.");
  if (typeof script !== "string" || !script.trim() || typeof stdin !== "string") throw new Problem(400,"Enter the program you want to run.");
  if (bytes.encode(script).length > 128 * 1024 || bytes.encode(stdin).length > 64 * 1024) {
    throw new Problem(413,"Code can be up to 128 KB and input can be up to 64 KB.");
  }
  const response = await jdoodle({
    ...account, script, language, versionIndex: languages[language].index,
    stdin: executionInput(language, script, stdin),
  });
  return formatResult(response, account);
}

function serverCredentials(): Credentials | null {
  const clientId = process.env.JDOODLE_CLIENT_ID?.trim();
  const clientSecret = process.env.JDOODLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? {clientId, clientSecret} : null;
}

export function connectionStatus() {
  return json({connected: Boolean(serverCredentials())});
}

export async function execute(req: Request) {
  try {
    const site = req.headers.get("sec-fetch-site");
    if (req.headers.get("x-compilerx") !== "1" || (site && site !== "same-origin" && site !== "none")) {
      return json({error:"Run code from the CompilerX workspace."}, 403);
    }
    const account = serverCredentials();
    if (!account) return json({error:"The site owner needs to configure JDoodle."}, 503);
    const payload = await bodyOf(req, 512 * 1024);
    return json(await runProgram(payload, account));
  } catch (err) {
    if (err instanceof Problem) return json({error: err.message}, err.status);
    return json({error:"Execution service unavailable. Please try again."}, 500);
  }
}
