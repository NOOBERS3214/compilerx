// Versions are JDoodle's zero-based indices, not major release numbers.
export const languages = {
  python3: { name: "Python 3", version: "3.14.3", index: "6", mode: "python", file: "main.py", color: "#ffdb5a", mark:"Py" },
  nodejs: { name: "JavaScript", version: "Node.js 20.9", index: "5", mode: "javascript", file: "main.js", color: "#f5dc48", mark:"JS" },
  typescript: { name: "TypeScript", version: "5.9.3", index: "1", mode: "typescript", file: "main.ts", color: "#508fe4", mark:"TS" },
  java: { name: "Java", version: "JDK 21", index: "5", mode: "java", file: "Main.java", color: "#e6825a", mark:"J" },
  c: { name: "C", version: "GCC 13.2", index: "6", mode: "c_cpp", file: "main.c", color: "#98b8dc", mark:"C" },
  cpp17: { name: "C++", version: "C++17 · GCC 13.2", index: "2", mode: "c_cpp", file: "main.cpp", color: "#83adfa", mark:"C++" },
  csharp: { name: "C#", version: ".NET 10", index:"6", mode: "csharp", file: "Program.cs", color: "#ba9aff", mark:"C#" },
  pascal: { name: "Pascal", version: "FPC 3.2.2", index: "3", mode: "pascal", file: "main.pas", color: "#e7b472", mark:"Pa" },
  go: { name: "Go", version: "1.21.4", index: "5", mode: "golang", file: "main.go", color: "#6edaf2", mark:"Go" },
  rust: { name: "Rust", version: "1.73", index: "5", mode: "rust", file: "main.rs", color: "#f3a484", mark:"Rs" },
  php: { name: "PHP", version: "8.2.12", index: "5", mode: "php", file: "main.php", color: "#a0abea", mark:"php" },
  ruby: { name: "Ruby", version: "3.2.0", index: "5", mode: "ruby", file: "main.rb", color: "#f78189", mark:"Rb" },
} as const;
export type Language = keyof typeof languages;
export function isLanguage(key: unknown): key is Language {
  return typeof key === "string" && Object.hasOwn(languages,key);
}
export type Draft = {script: string; stdin: string};
export type Program = Draft & {language: Language};
export type Result = {
  output: string;
  statusCode: number;
  memory?: string | number | null;
  cpuTime?: string | number | null;
  exitCode?: string | number;
  compilationStatus?: string | number;
  stderr?: string;
};

