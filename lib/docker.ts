import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { Problem } from "./http";
import type { Program, Result } from "./languages";

const image = "compilerx-runner:1";
const docker = promisify(execFile);
const active = new Set<string>();

export async function dockerReady() {
  try {
    await docker("docker", ["image", "inspect", "--format", "{{.Id}}", image], { timeout: 4000 });
    return true;
  } catch {
    return false;
  }
}

export function containerArgs(name: string) {
  return [
    "run", "--name", name, "--rm", "--interactive", "--pull=never",
    "--network=none", "--read-only", "--cap-drop=ALL", "--user=65534:65534",
    "--security-opt=no-new-privileges", "--log-driver=none",
    "--cpus=1", "--memory=512m", "--memory-swap=512m", "--pids-limit=64",
    "--ulimit", "nofile=256:256", "--ulimit", "fsize=33554432:33554432",
    "--tmpfs", "/tmp:rw,exec,nosuid,nodev,size=192m,mode=1777", image,
  ];
}

function parseResult(raw: string): Result {
  const data = JSON.parse(raw);
  if (typeof data.output !== "string" || typeof data.stderr !== "string" ||
      !Number.isInteger(data.exitCode) || !Number.isFinite(data.cpuTime) || !Number.isFinite(data.memory)) {
    throw new Error("Malformed runner response");
  }
  const { output, stderr, exitCode, cpuTime, memory } = data;
  const result: Result = {output, stderr, exitCode, cpuTime, memory, statusCode: 200};
  if (Number.isInteger(data.compilationStatus)) result.compilationStatus = data.compilationStatus;
  return result;
}

export async function runDocker(program: Program, userId: string, signal: AbortSignal) {
  if (active.has(userId)) throw new Problem(429, "Your previous program is still running.");
  if (active.size >= 4) throw new Problem(429, "All four runners are busy. Try again in a moment.");
  if (signal.aborted) throw new Problem(408, "Run cancelled.");
  const name = "compilerx-" + randomUUID();
  active.add(userId);
  try {
    const run = docker("docker", containerArgs(name), {
      signal, timeout: 30000, maxBuffer: 1024 * 1024, killSignal: "SIGKILL",
    });
    // The CLI can exit before consuming stdin if Docker is unavailable.
    run.child.stdin?.on("error", () => {}).end(JSON.stringify(program));
    const { stdout } = await run;
    return parseResult(stdout);
  } catch (error) {
    // Killing the CLI alone can leave the container running on the daemon.
    await docker("docker", ["rm", "--force", name], {timeout: 4000}).catch(() => {});
    if (signal.aborted) throw new Problem(408, "Run cancelled.");
    const failure = error as { code?: number; killed?: boolean };
    if (failure.killed || failure.code === 124 || failure.code === 137) {
      throw new Problem(504, "The program exceeded its time or memory limit.");
    }
    throw new Problem(503, "Docker could not run the program. Check the runner image and Docker service.");
  } finally {
    active.delete(userId);
  }
}
