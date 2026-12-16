export type Json = Record<string, unknown>;

export class Problem extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function json(value: unknown, status = 200) {
  return Response.json(value, {status, headers:{
    "Cache-Control":"no-store, private", "X-Content-Type-Options":"nosniff",
  }});
}

function record(x: unknown): x is Json {
  return !!x && typeof x === "object" && !Array.isArray(x);
}

export async function bodyOf(req: Request, limit: number): Promise<Json> {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new Problem(415, "Send JSON to this endpoint.");
  }
  const tooBig = new Problem(413, "This request is too large.");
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

export async function endpoint(request: Request, handler: () => Promise<Response>) {
  try {
    const site = request.headers.get("sec-fetch-site");
    if (request.method !== "GET" &&
        (request.headers.get("x-compilerx") !== "1" || (site && site !== "same-origin" && site !== "none"))) {
      throw new Problem(403, "Use the CompilerX workspace to complete this request.");
    }
    return await handler();
  } catch (err) {
    if (err instanceof Problem) return json({error: err.message}, err.status);
    return json({error: "Service unavailable. Check the database connection and try again."}, 503);
  }
}
