import test from "node:test";
import assert from "node:assert/strict";
import { runDocker, dockerReady } from "../lib/docker.ts";
import { languages } from "../lib/languages.ts";
import { starter } from "../lib/examples.ts";

const run = program => runDocker(program, "test-runner", AbortSignal.timeout(35000));

test("the runner image is available", async () => {
  assert.equal(await dockerReady(), true, "Start Docker and run npm run runner:build");
});

for (const language of Object.keys(languages)) {
  test("runs the " + language + " example inside a fresh container", async () => {
    const result = await run({language, ...starter(language)});
    assert.equal(result.exitCode, 0, [result.output, result.stderr].join("\n"));
    assert.match(result.output, /Fibonacci|Hello, world!|squared|Total: 29|Total: 10/);
  });
}

test("forwards stdin, uses a non-root account, and discards files between runs", async () => {
  const first = await run({language:"python3", stdin:"40\n", script:
    "import os\nassert os.getuid() != 0\nopen('/tmp/first-run','w').close()\nprint(int(input())+2)"});
  assert.equal(first.output, "42\n");
  const second = await run({language:"python3", stdin:"", script:
    "import os\nprint(os.path.exists('/tmp/first-run'))"});
  assert.equal(second.output, "False\n");
});

test("returns compiler diagnostics and caps output", async () => {
  const syntax = await run({language:"c", stdin:"", script:"int main( {"});
  assert.ok(syntax.compilationStatus);
  assert.match(syntax.stderr, /error/i);
  const flood = await run({language:"python3", stdin:"", script:"print('x' * 150000)"});
  assert.match(flood.stderr, /128 KiB/);
});
