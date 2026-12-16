import { dockerReady, runDocker } from "./docker";
import { executionInput } from "./examples";
import { bodyOf, json, Problem } from "./http";
import { jdoodleReady, runJDoodle } from "./jdoodle";
import { isLanguage } from "./languages";

function provider() {
  const choice = process.env.EXECUTION_PROVIDER || "docker";
  if (choice !== "docker" && choice !== "jdoodle") {
    throw new Problem(503, "The execution provider is not configured correctly.");
  }
  return choice;
}

export async function connectionStatus() {
  const engine = provider();
  const connected = engine === "docker" ? await dockerReady() : jdoodleReady();
  return json({connected, provider: engine});
}

export async function submit(request: Request, userId: string) {
  const {language, script, stdin = ""} = await bodyOf(request, 512 * 1024);
  if (!isLanguage(language)) throw new Problem(400, "Choose a supported language.");
  if (typeof script !== "string" || !script.trim() || typeof stdin !== "string") {
    throw new Problem(400, "Enter the program you want to run.");
  }
  if (Buffer.byteLength(script) > 128 * 1024 || Buffer.byteLength(stdin) > 64 * 1024) {
    throw new Problem(413, "Code can be up to 128 KB and input can be up to 64 KB.");
  }
  const program = {language, script, stdin: executionInput(language, script, stdin)};
  const result = provider() === "docker"
    ? await runDocker(program, userId, request.signal)
    : await runJDoodle(program);
  return json(result);
}
