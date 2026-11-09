// A step's preview (src/buddy/steps.ts) and how a run's steps carry it
// (src/buddy/run.ts): up to five rows in the conversation, the rest in the
// drawer's Changes tab.

import { test } from "node:test";
import assert from "node:assert/strict";
import { PREVIEW_ROWS, previewRows, stepView } from "../src/buddy/steps.ts";
import { applyRunEvent, makeChat, stepLine } from "../src/buddy/run.ts";

const kinds = (rows) => rows.map((r) => r.kind);

test("an edit is stacked: what went above what came, its counts said", () => {
  const view = stepView("a.ts", { edits: [{ old: "a\nb\nc\n", new: "a\nB\nc\n" }] });
  assert.deepEqual(view.counts, { added: 1, removed: 1 });
  assert.deepEqual(kinds(view.rows), ["context", "removed", "added", "context"]);
  const { rows, more } = previewRows(view);
  // The conversation shows only what changed, as few rows as there are.
  assert.deepEqual(rows.map((r) => r.text), ["b", "B"]);
  assert.equal(more, false);
});

test("past five changed rows, the rest is a ⤢ away", () => {
  const view = stepView("b.ts", { content: "1\n2\n3\n4\n5\n6\n7\n" });
  assert.deepEqual(view.counts, { added: 7, removed: 0 });
  const { rows, more } = previewRows(view);
  assert.equal(rows.length, PREVIEW_ROWS);
  assert.equal(more, true);
});

test("a command shows its first lines and the end of what it printed", () => {
  const out = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`).join("\n");
  const view = stepView("", { command: "npm test" }, { text: out, error: true });
  assert.equal(view.failed, true);
  const { rows, more } = previewRows(view);
  assert.deepEqual(rows.map((r) => r.text), ["npm test", "line 7", "line 8", "line 9", "line 10"]);
  assert.equal(more, true);
  // Still running: the command alone.
  assert.deepEqual(previewRows(stepView("", { command: "ls" })), { rows: [{ kind: "in", text: "ls" }], more: false });
});

test("too large, or nothing to preview", () => {
  assert.equal(stepView("x", { tooLarge: true }).tooLarge, true);
  assert.equal(stepView("x", {}), null);
});

test("a run's tool call and its output meet on one step", () => {
  const chat = makeChat({ name: "p", path: "/p" }, null, "New conversation");
  applyRunEvent(chat, { run: 1, kind: "tool", tool: "Bash", input: { command: "ls" }, id: "t1", detail: { command: "ls" } });
  applyRunEvent(chat, { run: 1, kind: "output", id: "t1", output: { text: "a.ts", error: false } });
  const step = chat.lines.at(-1);
  assert.equal(step.output.text, "a.ts");
  // A step without a preview stays a plain label.
  assert.equal(stepLine("Read", { file_path: "/p/a.ts" }).detail, undefined);
});
