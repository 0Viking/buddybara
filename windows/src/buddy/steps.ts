// A step's preview, kept free of the DOM (buddy.ts draws it): an edit, a new
// file or a command as Claude Code ran it. The conversation shows up to
// PREVIEW_ROWS of it, as few as there are; the drawer's Changes tab shows all
// of it. Diffs come from core/diff.ts, stacked: what went, then what came, as
// git shows them. Line numbers are left out: Claude Code sends the edited
// snippet, not the file, so they would count from the snippet.

import type { StepDetail, StepOutput } from "../core/bridge";
import { fromEdit, fromNew, type FileDiff } from "../core/diff";

/** How many rows a step shows in the conversation. */
export const PREVIEW_ROWS = 5;

/** A diff's line, a break between two hunks, or a command (`in`) and what it printed (`out`). */
export type Row =
  | { kind: "added" | "removed" | "context" | "in" | "out"; text: string }
  | { kind: "gap" };

export interface StepView {
  /** An edit's or a new file's lines added and removed; null for a command. */
  counts: { added: number; removed: number } | null;
  /** Everything there is to see, as the Changes tab shows it. */
  rows: Row[];
  /** Too big to preview (code.rs DETAIL_BYTES, or core/diff.ts's own limits). */
  tooLarge: boolean;
  /** A command that failed. */
  failed: boolean;
}

const textLines = (s: string) => s.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");

/** A step's whole view, or null when it has nothing to preview. */
export function stepView(path: string, detail: StepDetail, output?: StepOutput): StepView | null {
  if (detail.tooLarge) return { counts: null, rows: [], tooLarge: true, failed: false };
  if (detail.command != null) {
    const rows: Row[] = textLines(detail.command).map((text) => ({ kind: "in", text }));
    if (output?.text.trim()) rows.push(...textLines(output.text).map((text): Row => ({ kind: "out", text })));
    return { counts: null, rows, tooLarge: false, failed: output?.error === true };
  }
  let diffs: FileDiff[];
  if (detail.content != null) diffs = [fromNew(detail.content, path)];
  else if (detail.edits?.length) diffs = detail.edits.map((e) => fromEdit(e.old, e.new, path));
  else return null;
  const rows: Row[] = [];
  let added = 0;
  let removed = 0;
  let tooLarge = false;
  for (const d of diffs) {
    added += d.added;
    removed += d.removed;
    tooLarge ||= d.tooLarge;
    for (const hunk of d.hunks) {
      if (rows.length) rows.push({ kind: "gap" });
      for (const l of hunk.lines) rows.push({ kind: l.kind, text: l.text });
    }
  }
  return { counts: { added, removed }, rows, tooLarge: tooLarge && !rows.length, failed: false };
}

/**
 * What the conversation shows of a step: a diff's changed lines (its context
 * stays in the drawer), or a command's first lines and the end of what it
 * printed. `more`: there is more to see in the drawer.
 */
export function previewRows(view: StepView): { rows: Row[]; more: boolean } {
  if (view.counts) {
    const changed = view.rows.filter((r) => r.kind === "added" || r.kind === "removed");
    return { rows: changed.slice(0, PREVIEW_ROWS), more: changed.length > PREVIEW_ROWS };
  }
  const ins = view.rows.filter((r) => r.kind === "in");
  const outs = view.rows.filter((r) => r.kind === "out");
  // The command keeps at least a line, at most two when it printed something.
  const inRoom = outs.length ? Math.min(ins.length, 2) : Math.min(ins.length, PREVIEW_ROWS);
  const outRoom = Math.min(outs.length, PREVIEW_ROWS - inRoom);
  return {
    rows: [...ins.slice(0, inRoom), ...outs.slice(outs.length - outRoom)],
    more: ins.length > inRoom || outs.length > outRoom,
  };
}
