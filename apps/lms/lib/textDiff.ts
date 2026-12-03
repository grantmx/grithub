/**
 * Word-level diff for the moderator's "changes since the previous version"
 * view (design.md §14, 2026-12-03). Pure and dependency-free.
 */

export type DiffPart = { op: "same" | "add" | "del"; text: string };

/** Above this many token pairs, diff by line instead of by word (keeps it fast). */
const MAX_CELLS = 4_000_000;

const words = (s: string) => s.split(/(\s+)/).filter((t) => t !== "");
const lines = (s: string) => s.split(/(?<=\n)/).filter((t) => t !== "");

function lcsDiff(a: string[], b: string[]): DiffPart[] {
  // Trim the common prefix and suffix first: most edits are small.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const x = a.slice(start, endA);
  const y = b.slice(start, endB);
  const n = x.length;
  const m = y.length;
  // table[i][j] = LCS length of x[i..] and y[j..]
  const table = new Uint32Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[at(i, j)] = x[i] === y[j] ? table[at(i + 1, j + 1)]! + 1 : Math.max(table[at(i + 1, j)]!, table[at(i, j + 1)]!);
    }
  }
  const out: DiffPart[] = [];
  const push = (op: DiffPart["op"], text: string) => {
    const last = out[out.length - 1];
    if (last && last.op === op) last.text += text;
    else out.push({ op, text });
  };
  if (start) push("same", a.slice(0, start).join(""));
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      push("same", x[i]!);
      i++;
      j++;
    } else if (table[at(i + 1, j)]! >= table[at(i, j + 1)]!) {
      push("del", x[i++]!);
    } else {
      push("add", y[j++]!);
    }
  }
  while (i < n) push("del", x[i++]!);
  while (j < m) push("add", y[j++]!);
  if (endA < a.length) push("same", a.slice(endA).join(""));
  return out;
}

/** Diff two texts by word (or by line when they are very long). */
export function diffText(before: string, after: string): DiffPart[] {
  if (before === after) return before ? [{ op: "same", text: before }] : [];
  const a = words(before);
  const b = words(after);
  if (a.length * b.length <= MAX_CELLS) return lcsDiff(a, b);
  return lcsDiff(lines(before), lines(after));
}

/** True when the diff has any change. */
export const hasChanges = (parts: DiffPart[]) => parts.some((p) => p.op !== "same");
