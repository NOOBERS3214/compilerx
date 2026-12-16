"""Entrypoint for a single disposable CompilerX container."""

import json
import os
import resource
import selectors
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

# Only fixed commands are executed. The student's code and input are file data.
programs = {
    "python3": ("main.py", [], ["python3", "main.py"]),
    "nodejs": ("main.js", [], ["node", "main.js"]),
    "typescript": ("main.ts", [
        "node", "/opt/ts/node_modules/typescript/bin/tsc", "--target", "ES2022",
        "--module", "commonjs", "--typeRoots", "/opt/ts/node_modules/@types",
        "--skipLibCheck", "main.ts",
    ], ["node", "main.js"]),
    "java": ("Main.java", ["javac", "-J-Xmx160m", "Main.java"], ["java", "-Xmx192m", "Main"]),
    "c": ("main.c", ["gcc", "main.c", "-lm", "-o", "main"], ["./main"]),
    "cpp17": ("main.cpp", ["g++", "-std=c++17", "main.cpp", "-o", "main"], ["./main"]),
    "csharp": ("Program.cs", [], ["dotnet", "Program.dll"]),
    "pascal": ("main.pas", ["fpc", "-omain", "main.pas"], ["./main"]),
    "go": ("main.go", ["go", "build", "-o", "main", "main.go"], ["./main"]),
    "rust": ("main.rs", ["rustc", "--edition=2021", "main.rs", "-o", "main"], ["./main"]),
    "php": ("main.php", [], ["php", "main.php"]),
    "ruby": ("main.rb", [], ["ruby", "main.rb"]),
}


def execute(command, stdin):
    output = bytearray()
    errors = bytearray()
    remaining = 128 * 1024
    with tempfile.TemporaryFile() as source, selectors.DefaultSelector() as pipes:
        source.write(stdin.encode())
        source.seek(0)
        with subprocess.Popen(command, stdin=source, stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE) as child:
            pipes.register(child.stdout, selectors.EVENT_READ, output)
            pipes.register(child.stderr, selectors.EVENT_READ, errors)
            while pipes.get_map():
                for key, _ in pipes.select():
                    block = os.read(key.fd, 8192)
                    if not block:
                        pipes.unregister(key.fileobj)
                        continue
                    if len(block) > remaining:
                        child.kill()
                        return {"output": "", "stderr": "Output exceeded 128 KiB.", "exitCode": 1}
                    key.data.extend(block)
                    remaining -= len(block)
            return {"output": output.decode(errors="replace"),
                    "stderr": errors.decode(errors="replace"), "exitCode": child.wait()}


def csharp_compiler():
    # Use the SDK's offline compiler and reference pack without a project restore.
    root = Path(shutil.which("dotnet")).resolve().parent
    compiler = next(root.glob("sdk/10.*/Roslyn/bincore/csc.dll"))
    references = root.glob("packs/Microsoft.NETCore.App.Ref/10.*/ref/net10.0/*.dll")
    runtime = {"tfm": "net10.0", "framework": {"name": "Microsoft.NETCore.App", "version": "10.0.0"}}
    Path("Program.runtimeconfig.json").write_text(json.dumps({"runtimeOptions": runtime}))
    return ["dotnet", str(compiler), "-nologo", "-noconfig", "-nostdlib+", "-target:exe",
            "-out:Program.dll", *("-r:" + str(path) for path in references), "Program.cs"]


def main():
    submission = json.load(sys.stdin)
    filename, compiler, command = programs[submission["language"]]
    os.chdir(tempfile.mkdtemp(dir="/tmp"))
    Path(filename).write_text(submission["script"], encoding="utf-8")
    if submission["language"] == "csharp":
        compiler = csharp_compiler()
    if compiler:
        compiled = execute(compiler, "")
        if compiled["exitCode"]:
            return {**compiled, "compilationStatus": compiled["exitCode"]}
    return execute(command, submission["stdin"])


if __name__ == "__main__":
    result = main()
    usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    result["cpuTime"] = round(usage.ru_utime + usage.ru_stime, 3)
    result["memory"] = usage.ru_maxrss
    print(json.dumps(result, ensure_ascii=False))
