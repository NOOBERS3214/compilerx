import { test, afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { connectionStatus, submit } from "../lib/execution.ts";
import { endpoint } from "../lib/http.ts";
import { languages } from "../lib/languages.ts";
import { starter } from "../lib/examples.ts";

const example = {language: "python3", script: "print(int(input()) + 2)", stdin: "40"};
const headers = {"content-type": "application/json", "x-compilerx": "1"};
function run(body, moreHeaders = {}) {
  const request = new Request("http://localhost/api/execute", {
    method: "POST",
    headers: {...headers, ...moreHeaders},
    body: typeof body === "string" ? body : JSON.stringify(body)
  });
  return endpoint(request, () => submit(request, "test-student"));
}

const originalFetch = globalThis.fetch;
let requests;
beforeEach(() => {
  process.env.EXECUTION_PROVIDER = "jdoodle";
  process.env.JDOODLE_CLIENT_ID = "test-id";
  process.env.JDOODLE_CLIENT_SECRET = "test-secret";
  requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({url, ...init});
    return Response.json({output: "42\n", cpuTime: "0.01", statusCode: 200});
  };
});
afterEach(() => {
  delete process.env.EXECUTION_PROVIDER;
  globalThis.fetch = originalFetch;
  delete process.env.JDOODLE_CLIENT_ID;
  delete process.env.JDOODLE_CLIENT_SECRET;
});

test("status is read-only and does not expose credentials", async () => {
  assert.deepEqual(await (await connectionStatus()).json(), {connected: true, provider: "jdoodle"});
  delete process.env.JDOODLE_CLIENT_SECRET;
  assert.deepEqual(await (await connectionStatus()).json(), {connected: false, provider: "jdoodle"});
  assert.equal((await run(example)).status, 503);
  assert.equal(requests.length, 0);
});
test("uses only the server's account and version for authenticated submissions", async () => {
  const res = await run({...example, clientSecret: "override", clientId: "override", versionIndex: "100", url: "other"});
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.deepEqual(await res.json(), {output: "42\n", cpuTime: "0.01", statusCode: 200});
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://api.jdoodle.com/v1/execute");
  assert.equal(requests[0].redirect, "manual");
  assert.deepEqual(JSON.parse(requests[0].body), {
    ...example, clientId: "test-id", clientSecret: "test-secret", versionIndex: languages.python3.index
  });
});
test("all language examples pass validation and send the documented version", async () => {
  for (const [language, v] of Object.entries(languages)) {
    const res = await run({language, ...starter(language)});
    assert.equal(res.status, 200);
    assert.equal(JSON.parse(requests.at(-1).body).versionIndex, v.index);
  }
});
test("rejects unsupported languages, malformed content and excessive input locally", async () => {
  for (const data of ["{", {}, {...example, script: " "}, {...example, language: "constructor"}]) {
    assert.equal((await run(data)).status, 400);
  }
  assert.equal((await run({...example, script:"x".repeat(131073)})).status, 413);
  assert.equal((await run({...example, stdin:"x".repeat(65537)})).status, 413);
  assert.equal((await run("x".repeat(524289))).status, 413);
  assert.equal((await run(example, {"content-type": "text/plain"})).status, 415);
  assert.equal(requests.length, 0);
});
test("rejects foreign browser origins and missing workspace header", async () => {
  assert.equal((await run(example, {"sec-fetch-site": "cross-site"})).status, 403);
  assert.equal((await run(example, {"x-compilerx": ""})).status, 403);
  assert.equal(requests.length, 0);
});
test("strips private upstream data including echoed credentials", async () => {
  globalThis.fetch = async () => Response.json({output: "test-secret", stderr: "test-id", extra: "hidden", memory: "test-secret", exitCode: 1});
  assert.deepEqual(await (await run(example)).json(), {
    output: "[redacted]", stderr: "[redacted]", statusCode: 200, exitCode: 1
  });
});
test("quota errors, redirects and connection errors have safe responses", async () => {
  for (const [upstream, expected] of [[429,429],[402,429],[401,502],[403,502],[307,502],[500,502]]) {
    globalThis.fetch = async () => Response.json({error:"test-secret"}, {status: upstream});
    const res = await run(example);
    assert.equal(res.status, expected);
    assert.doesNotMatch(await res.text(), /test-secret/);
  }
});
test("blank input on built-in examples uses defaults without changing user programs", async () => {
  for (const [language, expected] of [["python3", "10"], ["java", "world"], ["nodejs", "world"], ["c", ""]]) {
    const payload = {language, ...starter(language)};
    await run(payload);
    assert.equal(JSON.parse(requests.at(-1).body).stdin, expected);
    await run({...payload, stdin: "8\n"});
    assert.equal(JSON.parse(requests.at(-1).body).stdin, "8\n");
    await run({...payload, script: payload.script + " "});
    assert.equal(JSON.parse(requests.at(-1).body).stdin, "");
  }
});
