import test from "node:test";
import assert from "node:assert/strict";
import { containerArgs, runDocker } from "../lib/docker.ts";

test("the Docker launch policy keeps student data off the command line and limits resources", () => {
  const args = containerArgs("compilerx-test");
  for (const arg of ["--network=none", "--read-only", "--cap-drop=ALL", "--user=65534:65534",
    "--security-opt=no-new-privileges", "--cpus=1", "--memory=512m", "--memory-swap=512m",
    "--pids-limit=64", "--rm", "--pull=never", "--tmpfs", "--log-driver=none"]) {
    assert.ok(args.includes(arg), arg);
  }
  assert.equal(args.at(-1), "compilerx-runner:1");
  assert.equal(args.some(arg => /^(-v|--volume|--mount|--privileged|--env)/.test(arg)), false);
});

test("cancelled programs never start", async () => {
  await assert.rejects(runDocker({language:"c", script:"", stdin:""}, "test", AbortSignal.abort()),
    { status: 408 });
});
