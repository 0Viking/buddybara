// The buddy panel's conversations (buddy.ts), kept free of the DOM: what a run
// says turns into lines, and times into "3 min ago". Tested on their own.

import type { CodeMessage, CodeProject, CodeRunEvent, PaneInfo, StepDetail, StepOutput } from "../core/bridge";
import { stepLabel } from "../island/hooks";
import { language, t } from "../i18n/i18n";

/**
 * `files`: a user line's attachments, by path. "compacting" / "compacted":
 * Claude Code summarizing the conversation, then done (`tokens`: how big it
 * was, when Claude Code said).
 */
export type Line = {
  role: "user" | "assistant" | "step" | "error" | "compacting" | "compacted";
  text: string;
  files?: string[];
  tokens?: number;
  /** A step's tool, the file it works on, its call id, what it previews and what it printed (buddy/steps.ts). */
  tool?: string;
  path?: string;
  id?: string;
  detail?: StepDetail;
  output?: StepOutput;
};

/** A conversation keeps the previews of only its newest steps (code.rs DETAILED_STEPS). */
const DETAILED_STEPS = 60;

/** A step as the conversation shows it: its label, and its preview when it has one. */
export function stepLine(tool: string, input: Record<string, unknown>, id?: string, detail?: StepDetail, output?: StepOutput): Line {
  const line: Line = { role: "step", text: stepLabel(tool, input) };
  if (!detail) return line;
  const path = typeof input.file_path === "string" ? input.file_path : undefined;
  return { ...line, tool, path, id, detail, output };
}

/** Only the newest DETAILED_STEPS steps keep a preview: a long run stays light. */
function trimPreviews(lines: Line[]) {
  let kept = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (l.role !== "step" || !l.detail) continue;
    if (++kept > DETAILED_STEPS) {
      delete l.detail;
      delete l.output;
    }
  }
}

/** Typed while a run that can't take it was at work: the next turn, sent when that run ends. */
export interface Queued {
  text: string;
  files: string[];
}

/** A conversation on screen. `id` is null until a new one's run names it. */
export interface Chat {
  project: CodeProject;
  id: string | null;
  title: string;
  lines: Line[];
  loading: boolean;
  /** The run working on it (code.rs run id), while one is. */
  run: number | null;
  /** A run between turns, kept alive by its background tasks (a dev server):
   *  the next message goes into it, and a turn it starts by itself shows up. */
  alive?: number | null;
  queue: Queued[];
  /** Side questions (/btw) about a conversation: shown in the drawer, never saved. */
  side?: boolean;
  /** How its run ended: with an error, or stopped by the user. */
  failed: boolean;
  stopped: boolean;
  /** A conversation with another model than Claude Code (chat.rs): no session, not saved. */
  other?: OtherModel;
  /** Plugins' panes open in it (buddy/pane.ts), and the run that holds them: they go with it. */
  panes?: PaneInfo[];
  paneRun?: number | null;
}

/** Another model a conversation goes to: a provider of Settings → AI models and its model. */
export interface OtherModel {
  provider: string;
  model: string;
}

export function makeChat(project: CodeProject, id: string | null, title: string): Chat {
  return { project, id, title, lines: [], loading: false, run: null, queue: [], failed: false, stopped: false };
}

/** "3 min ago", or the date once it is more than a day old. */
export function ago(seconds: number, now = Date.now()): string {
  if (!seconds) return "";
  const s = now / 1000 - seconds;
  if (s < 60) return t("just now");
  if (s < 3600) return t("{n} min ago", { n: Math.floor(s / 60) });
  if (s < 86400) return t("{n} h ago", { n: Math.floor(s / 3600) });
  return new Date(seconds * 1000).toLocaleDateString(language(), { day: "numeric", month: "short" });
}

/** The last folder of a path, for a project the list doesn't have. */
export function folderOf(path: string): string {
  const parts = path.replace(/[\\/]+$/, "").split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

/** A token count as it is said: 850, 74k, 1.2M. */
export function tokensShort(n: number): string {
  if (n < 1000) return String(Math.round(n));
  if (n < 999_500) return `${Math.round(n / 1000)}k`;
  return `${Math.round(n / 100_000) / 10}M`;
}

/** Where the "Compacting…" line still waiting for its end is, or -1. */
function compacting(chat: Chat): number {
  for (let i = chat.lines.length - 1; i >= 0; i--) if (chat.lines[i].role === "compacting") return i;
  return -1;
}

/** A compaction done: how big the conversation was, when that is known. */
function compactedLine(tokens: number | null | undefined): Line {
  return tokens ? { role: "compacted", text: "", tokens } : { role: "compacted", text: "" };
}

/** Adds what a run said to its conversation (code.rs `events`). */
export function applyRunEvent(chat: Chat, e: CodeRunEvent) {
  const last = chat.lines[chat.lines.length - 1];
  switch (e.kind) {
    case "compacting":
      if (compacting(chat) < 0) chat.lines.push({ role: "compacting", text: "" });
      break;
    case "compacted": {
      const at = compacting(chat);
      if (at >= 0) chat.lines[at] = compactedLine(e.tokens);
      else chat.lines.push(compactedLine(e.tokens));
      break;
    }
    case "compact_failed": {
      const at = compacting(chat);
      if (at >= 0) chat.lines.splice(at, 1);
      chat.lines.push({ role: "error", text: e.text || t("Couldn't compact the conversation.") });
      break;
    }
    case "compact_skipped": {
      // Claude Code found it needn't compact after all: nothing to show.
      const at = compacting(chat);
      if (at >= 0) chat.lines.splice(at, 1);
      break;
    }
    case "init":
      if (e.session) chat.id = e.session;
      break;
    case "panes":
      // The run holding them answers for them.
      chat.panes = Array.isArray(e.panes) ? e.panes : [];
      chat.paneRun = chat.panes.length ? e.run : null;
      break;
    case "exit":
      // Its run gone, its panes are too.
      if (chat.paneRun === e.run) {
        chat.panes = [];
        chat.paneRun = null;
      }
      break;
    case "title":
      // Renamed (/rename). A side question's title says which conversation it is about: kept.
      if (e.text && !chat.side) chat.title = e.text;
      break;
    case "text":
      if (!e.text) break;
      // The pieces of one answer read as one message, as in the transcript.
      if (last?.role === "assistant") last.text += `\n\n${e.text}`;
      else chat.lines.push({ role: "assistant", text: e.text });
      break;
    case "tool":
      chat.lines.push(stepLine(e.tool ?? "Tool", e.input ?? {}, e.id, e.detail));
      if (e.detail) trimPreviews(chat.lines);
      break;
    case "output": {
      // What a command printed: on the step that ran it.
      for (let i = chat.lines.length - 1; e.id && e.output && i >= 0; i--) {
        const step = chat.lines[i];
        if (step.role !== "step" || step.id !== e.id) continue;
        if (step.detail?.command != null) step.output = e.output;
        break;
      }
      break;
    }
    case "result": {
      chat.failed = e.error === true;
      // A compaction that never said how it ended (cancelled) is over with the turn.
      const stale = compacting(chat);
      if (stale >= 0) chat.lines.splice(stale, 1);
      // The turn's last answer: messages sent while it was written may follow
      // it, and so may a compaction.
      let at = chat.lines.length - 1;
      while (chat.lines[at]?.role === "user" || chat.lines[at]?.role === "compacted") at--;
      const answer = chat.lines[at]?.role === "assistant" ? chat.lines[at] : undefined;
      if (e.error) {
        const text = e.text || "Claude Code stopped.";
        // An API error comes as Claude's answer first, then as the result: one
        // red line, not the same words twice.
        if (answer?.text.endsWith(text)) {
          answer.text = answer.text.slice(0, -text.length).trimEnd();
          if (!answer.text) chat.lines.splice(at, 1);
        }
        chat.lines.push({ role: "error", text });
      }
      // The result repeats the last answer; anything else is news.
      else if (e.text && !answer?.text.endsWith(e.text)) {
        chat.lines.push({ role: "assistant", text: e.text });
      }
      if (e.session) chat.id = e.session;
      break;
    }
  }
}

/** Heads the list of files code.rs `with_attachments` puts after a prompt. */
const ATTACHED = "Attached files:";

/** A sent prompt split back into what was typed and the files it came with. */
export function splitAttachments(text: string): { text: string; files: string[] } {
  const at = text.lastIndexOf(ATTACHED);
  if (at < 0) return { text, files: [] };
  const typed = text.slice(0, at);
  const items = text.slice(at + ATTACHED.length).split("\n").filter((l) => l.trim());
  if ((typed && !typed.endsWith("\n\n")) || !items.length || !items.every((l) => l.startsWith("- "))) {
    return { text, files: [] };
  }
  return { text: typed.trimEnd(), files: items.map((l) => l.slice(2).trim()) };
}

export function userLine(text: string, files: string[]): Line {
  return files.length ? { role: "user", text, files } : { role: "user", text };
}

/** A line of a conversation read back from its file, drawn as a live run draws it. */
export function lineOf(m: CodeMessage): Line {
  if (m.role === "step") return stepLine(m.tool ?? "Tool", m.input ?? {}, m.id, m.detail, m.output);
  if (m.role === "compacted") return compactedLine(m.tokens);
  if (m.role === "user") {
    const sent = splitAttachments(m.text);
    return userLine(sent.text, sent.files);
  }
  return { role: m.role, text: m.text };
}

/** Several queued turns as the one message they go as. */
export function mergeQueued(items: Queued[]): Queued {
  return { text: items.map((q) => q.text).filter(Boolean).join("\n\n"), files: items.flatMap((q) => q.files) };
}

/** The queued turns as one prompt, moved into the conversation (`lines`) as they go. */
export function takeQueue(chat: Chat): { prompt: string; attachments: string[]; lines: Line[] } | null {
  if (!chat.queue.length) return null;
  const queued = chat.queue;
  chat.queue = [];
  const lines = queued.map((q) => userLine(q.text, q.files));
  chat.lines.push(...lines);
  const next = mergeQueued(queued);
  return { prompt: next.text, attachments: next.files, lines };
}

/** The queued turns taken back unsent (their run failed or was stopped). */
export function dropQueue(chat: Chat): Queued | null {
  if (!chat.queue.length) return null;
  const queued = chat.queue;
  chat.queue = [];
  return mergeQueued(queued);
}

/** What one run takes (code.rs MAX_PROMPT, files.rs MAX_ATTACHMENTS and PASTE_MAX). */
export const MAX_PROMPT = 100_000;
export const MAX_ATTACHMENTS = 20;
export const PASTE_MAX_MB = 25;

/** The length code.rs counts for a message: characters of the prompt it makes (`with_attachments`). */
export function sentLength(text: string, files: string[]): number {
  if (!files.length) return [...text].length;
  const list = `${ATTACHED}\n${files.map((f) => `- ${f}`).join("\n")}`;
  return [...(text ? `${text}\n\n${list}` : list)].length;
}

/** Why code.rs would refuse this message, said before anything is cleared; null when it can go. */
export function tooBig(text: string, files: string[]): string | null {
  if (files.length > MAX_ATTACHMENTS) return t("At most {max} files at a time.", { max: MAX_ATTACHMENTS });
  if (sentLength(text, files) > MAX_PROMPT) return t("A message is at most {max} characters.", { max: MAX_PROMPT });
  return null;
}

const IMAGE_TYPES: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/bmp": "bmp",
};

/**
 * The name a pasted file goes under: its own when it is a real file name in
 * plain ASCII (a header carries it), else `pasted-<date>-<time>.<type>` — a
 * screenshot comes off the clipboard as "image.png", every time.
 */
export function pastedName(name: string, type: string, now = new Date()): string {
  const plain = name.replace(/[^\w .()-]/g, "").trim();
  if (/^[^.].*\.\w+$/.test(plain) && !/^image\.\w+$/i.test(plain)) return plain;
  const p = (n: number) => String(n).padStart(2, "0");
  const day = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}`;
  const time = `${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
  const ext = IMAGE_TYPES[type] ?? /\.(\w+)$/.exec(plain)?.[1] ?? "bin";
  return `pasted-${day}-${time}.${ext}`;
}
