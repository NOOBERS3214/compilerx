import { Problem, type Json } from "./http";
import { languages, type Program, type Result } from "./languages";

type Credentials = {clientId: string; clientSecret: string};
const JD = "https://api.jdoodle.com/v1/execute";

function record(x: unknown): x is Json {
  return !!x && typeof x === "object" && !Array.isArray(x);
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

function serverCredentials(): Credentials | null {
  const clientId = process.env.JDOODLE_CLIENT_ID?.trim();
  const clientSecret = process.env.JDOODLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? {clientId, clientSecret} : null;
}

export function jdoodleReady() {
  return Boolean(serverCredentials());
}

export async function runJDoodle(program: Program) {
  const account = serverCredentials();
  if (!account) throw new Problem(503, "The site owner needs to configure JDoodle.");
  const response = await jdoodle({
    ...account, ...program, versionIndex: languages[program.language].index,
  });
  return formatResult(response, account);
}
