import type { Language } from "./languages";

export type PasteSize = { pasted: number; total: number };
export type PasteAlert = {
  id: string;
  name: string;
  language: Language;
  percent: number;
  occurrences: number;
  receivedAt: string;
};

// Use the same rule in the editor and on the server. A complete one-line
// exercise can be short (e.g. print(1)). Partial pastes need more substance.
export function pastePercent(pasted: unknown, total: unknown): number | null {
  if (typeof pasted !== "number" || typeof total !== "number" ||
      !Number.isSafeInteger(pasted) || !Number.isSafeInteger(total) ||
      pasted < 8 || pasted > total || total > 10_000_000) return null;
  if (pasted === total) return 100;
  if (pasted < 40 || pasted * 5 < total * 4) return null;
  return Math.floor(pasted * 100 / total);
}

function codeSize(source: string) {
  return source.replace(/\s/g, "").length;
}

// Compare the resulting file to the code outside the old selection. This
// handles both Select All → Paste and pastes into empty files without ever
// reading the system clipboard. Only the two counts leave the editor.
export function measurePaste(before: string, selected: string, after: string): PasteSize | null {
  if (before === after) return null;
  const total = codeSize(after);
  const pasted = total - (codeSize(before) - codeSize(selected));
  return pastePercent(pasted, total) === null ? null : {pasted, total};
}
