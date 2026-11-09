// Thin wrapper over the Tauri commands/events. Every call is a no-op when the
// page is opened in a plain browser, so the island can be iterated on with
// `npm run dev` alone.

import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import type { Settings } from "./state";

export const IS_TAURI =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  if (!IS_TAURI) return null;
  try {
    return await invoke<T>(cmd, args);
  } catch (err) {
    console.error(`[buddybara] ${cmd} failed`, err);
    return null;
  }
}

export interface BootInfo {
  settings: Settings;
  /** Logical screen rect of the monitor the island lives on. */
  screen: { x: number; y: number; width: number; height: number; scale: number };
  version: string;
  hookPath: string;
  /** False where the OS has no global cursor (Wayland): see Island.followPageCursor. */
  cursorPoll: boolean;
}

/** A folder under ~/projects (code.rs Project). `last`: Unix seconds, 0 = never. */
export interface CodeProject {
  name: string;
  path: string;
  sessions: number;
  last: number;
  /** Not in the projects folder: a folder Claude Code has sessions for (VS Code's, a terminal's). */
  elsewhere: boolean;
}

/** One of a project's Claude Code conversations (code.rs Session). */
export interface CodeSession {
  id: string;
  title: string;
  prompt: string;
  last: number;
}

/** A conversation's line (code.rs Message): a step carries its tool, worded on this side. */
export interface CodeMessage {
  /** "compacted": where Claude Code summarized the conversation before it. */
  role: "user" | "assistant" | "step" | "compacted";
  text: string;
  tool?: string;
  input?: Record<string, unknown>;
  /** A compaction's: how big the conversation was, in tokens. */
  tokens?: number;
  /** A step's tool call id, what it previews, and what it printed (code.rs Message). */
  id?: string;
  detail?: StepDetail;
  output?: StepOutput;
}

/** What a step previews (code.rs detail): an edit's old and new text, a written file, a command. */
export interface StepDetail {
  edits?: { old: string; new: string }[];
  content?: string;
  command?: string;
  /** Past code.rs DETAIL_BYTES: nothing to preview. */
  tooLarge?: boolean;
}

/** What a step printed (code.rs output_of): the end of it, and whether the tool failed. */
export interface StepOutput {
  text: string;
  error: boolean;
}

/** An entry of the `/` menu as Claude Code lists it (code.rs SlashCommand): built in, a skill, a plugin's. */
export interface SlashCommand {
  name: string;
  description: string;
  argumentHint: string;
  aliases: string[];
  builtin: boolean;
  /** A command a plugin's code registered (`/forecast`): which plugin. */
  plugin?: string;
}

/** How a run works: a permission mode of the picker, an effort and a model (null = Claude Code's). */
export interface CodeRunOptions {
  mode: string;
  effort: string | null;
  model: string | null;
  /** Workflows on every task, together with `effort` (whatever its level). */
  ultracode: boolean;
  /** A side question (/btw): a copy of the conversation, never saved (code.rs Options.btw). */
  btw?: boolean;
}

/** What Buddybara needs before it can work (setup.rs Status). */
export interface SetupStatus {
  claude: boolean;
  signedIn: boolean;
  hooks: boolean;
  root: string;
  /** Other folders listed because Claude Code has sessions for them. */
  elsewhere: number;
}

/** Something a plugin runs by itself (addons.rs Run): "remote" is a server at an address it connects to. */
export interface AddonRun {
  kind: "hook" | "server" | "remote" | "lsp";
  name: string;
  detail: string;
}

/** A plugin a marketplace offers; `unknown`: it can't be looked inside before it is installed. */
export interface MarketPlugin {
  name: string;
  description: string;
  commands: string[];
  runs: AddonRun[];
  unknown: boolean;
  installed: boolean;
}

/** What Settings shows before installing something added by hand (addons.rs Preview). */
export interface AddonPreview {
  id: string;
  kind: "skill" | "skills" | "command" | "plugin" | "marketplace";
  name: string;
  description: string;
  commands: string[];
  runs: AddonRun[];
  replaces: boolean;
  problem: string | null;
  plugins: MarketPlugin[];
}

/** A plugin Claude Code has (addons.rs InstalledPlugin). */
export interface InstalledPlugin {
  id: string;
  name: string;
  marketplace: string;
  version: string;
  enabled: boolean;
  description: string;
  commands: string[];
  servers: number;
  hooks: number;
  source: "directory" | "official" | "managed" | "yours" | "other";
  /** Where Claude Code installed it: "user", "project" or "local" (one project only), "managed". */
  scope: string;
  /** The project of a "project" or "local" install; empty otherwise. */
  project: string;
  /** A newer version is known: Update shows only then. */
  update: boolean;
}

export interface MySkill {
  name: string;
  kind: "skill" | "command";
  /** Its SKILL.md, or its .md. */
  path: string;
}

export interface NewSkill {
  name: string;
  description: string;
  hint: string;
  instructions: string;
  /** Claude may use it by itself, not only when it is typed. */
  auto: boolean;
}

/** A conversation's totals (code.rs SessionUsage): cost in US dollars, durations in milliseconds. */
export interface SessionUsage {
  project: string;
  session: string;
  title: string;
  costUsd: number;
  /** Time spent waiting on the API. */
  apiMs: number;
  /** Time since it started, all its runs together. */
  wallMs: number;
  linesAdded: number;
  linesRemoved: number;
  /** A model with no known price was used: the cost leaves it out. */
  unknownCost: boolean;
}

/** One `code-run` event: what code.rs `events` makes of Claude Code's stream. */
export interface CodeRunEvent {
  run: number;
  kind:
    | "init" | "text" | "tool" | "result" | "exit" | "compacting" | "compacted" | "compact_failed" | "compact_skipped" | "title"
    | "panes" | "ui_invalidate" | "ui_toast" | "commands_changed" | "output";
  session?: string | null;
  text?: string;
  tool?: string;
  input?: Record<string, unknown>;
  /** On "tool": its call id and what it previews; on "output": the id it answers, and what it printed. */
  id?: string;
  detail?: StepDetail;
  output?: StepOutput;
  error?: boolean;
  /** On a result: background tasks still running, which keep the run alive between turns. */
  background?: number;
  /** On a result: plugins' panes open, which keep it alive too. */
  panes?: number | PaneInfo[];
  /** On "panes": the pane a plugin asks to be shown. */
  focus?: string | null;
  /** On "init": the session's commands, by name. */
  commands?: string[];
  /** On "ui_invalidate": the panes whose content changed; null: all of them. */
  instances?: string[] | null;
  /** On "compacted": how big the conversation was, in tokens. ("title": `text` is the session's new name.) */
  tokens?: number | null;
}

/** What an edition's MCP call came to (edition.rs Called): the tool's content, or why it didn't answer. */
export interface EditionCall {
  state: "connected" | "needsAuth" | "failed" | "pending" | "disabled" | "missing";
  content?: { type: string; text?: string }[];
  error?: string;
}

/** A plugin's pane open in a run (code.rs `ui_panes`). */
export interface PaneInfo {
  id: string;
  title: string;
  plugin: string;
}

export const Bridge = {
  boot: () => call<BootInfo>("boot"),
  /** The system's languages as the webview sees them, for Rust's own texts (i18n.rs). */
  setSystemLanguages: (languages: string[]) => call<void>("set_system_languages", { languages }),

  saveSettings: (settings: Settings) => call<void>("save_settings", { settings }),

  /** Shrink the window down to the invisible wake strip (hidden) or back to full. */
  setCollapsed: (collapsed: boolean) => call<void>("set_collapsed", { collapsed }),
  /** The panel's grip: its new size in logical px; `done` saves it (island.rs panel_resize). */
  panelResize: (width: number, height: number, done: boolean) => call<void>("panel_resize", { width, height, done }),
  /** Which side of Buddybara the open panel is on: -1 left, 1 right, 0 closed. */
  panelSide: () => call<number>("panel_side"),

  /**
   * Pushes the island shape in window coordinates. Rust flips click-through from
   * its own cursor poll, so the flag is never a frame behind a click.
   */
  setIslandRect: (x: number, y: number, width: number, height: number) =>
    call<void>("set_island_rect", { x, y, width, height }),

  /** Give the window keyboard focus (chat field) and take it away again. */
  focusWindow: (focused: boolean) => call<void>("focus_window", { focused }),

  reposition: () => call<void>("reposition"),

  openUrl: (url: string) => call<void>("open_url", { url }),
  /** A file or folder a link in an answer points at: shown (VS Code, File Explorer), never run. */
  openPath: (path: string, line: number | null, base: string | null) =>
    callOrThrow<void>("open_path", { path, line, base }),

  /** `page`: the Settings page to show (settings/main.ts PageId). */
  openSettingsWindow: (page?: string) => call<void>("open_settings_window", { page }),
  /** The first-run screen (setup.rs): what is missing, and the steps it starts. */
  setupStatus: () => callOrThrow<SetupStatus>("setup_status"),
  setupStart: (step: "install" | "login" | "logout") => callOrThrow<void>("setup_start", { step }),

  /** Writes to %LOCALAPPDATA%\Buddybara\buddybara.log, next to the Rust lines. */
  log: (message: string) => call<void>("log_line", { message }),

  // ── Claude Code hooks ─────────────────────────────────────────────────────
  hooksStatus: () => call<HookStatus>("hooks_status"),
  /** Diff to show before anything is written. `install: false` previews removal. */
  hooksPreview: (install: boolean) => callOrThrow<HookPreview>("hooks_preview", { install }),
  /**
   * Writes ~/.claude/settings.json — only ever after an explicit click, and only
   * when the file still matches the preview the user looked at.
   */
  hooksApply: (install: boolean, fingerprint: string) =>
    callOrThrow<string>("hooks_apply", { install, fingerprint }),

  // ── Other agents' hooks and plugins (src-tauri/src/agents.rs) ─────────────
  agentHooksList: () => call<AgentHookStatus[]>("agent_hooks_list"),
  /** Diff to show before anything is written. `install: false` previews removal. */
  agentHooksPreview: (agent: string, install: boolean) =>
    callOrThrow<AgentHookPlan>("agent_hooks_preview", { agent, install }),
  /**
   * Writes the agent's config — only ever after an explicit click, and only when
   * it still matches the preview the user looked at. Returns the backups taken.
   */
  agentHooksApply: (agent: string, install: boolean, fingerprint: string) =>
    callOrThrow<string>("agent_hooks_apply", { agent, install, fingerprint }),

  // ── Plan usage: the status line relay, installed apart from the hooks ──────
  /** Diff of the status line change. `install: false` previews taking the relay out. */
  statusLinePreview: (install: boolean) => callOrThrow<HookPreview>("status_line_preview", { install }),
  /** Same rules as hooksApply: an explicit click, and only for the diff that was shown. */
  statusLineApply: (install: boolean, fingerprint: string) =>
    callOrThrow<string>("status_line_apply", { install, fingerprint }),
  /** What Claude Code's /usage prints (claude.rs plan_usage), or null. */
  claudePlanUsage: () => call<unknown>("claude_plan_usage"),

  // ── Services: the integration pollers (src-tauri/src/integrations.rs) ─────
  /** Polls one service now; its `integration` event follows. */
  refreshIntegration: (id: string) => call<void>("refresh_integration", { id }),
  /** The GitHub card is on screen: Rust refetches `section` if it is stale. */
  githubRefresh: (section: "pulse" | "activity") => call<void>("github_refresh", { section }),
  /** Opens the n8n instance whose address is in the Credential Manager. */
  openN8n: () => call<void>("open_n8n"),

  // ── Other models in the chat (src-tauri/src/chat.rs) ──────────────────────
  /** The models a provider offers (it needs its key, or a server its address). */
  chatModels: (provider: string) => callOrThrow<ModelInfo[]>("chat_models", { provider }),
  /** One answer to the conversation; a model server streams it as `chat-delta` events for `run`. */
  chatSend: (provider: string, model: string, turns: { role: string; content: string }[], run: number) =>
    callOrThrow<string>("chat_send", { provider, model, turns, run }),
  /** Settings → AI models → Connect: the address as kept, and the server's models. */
  localConnect: (id: string, url: string) => callOrThrow<LocalConnected>("local_connect", { id, url }),
  /** The OpenAI-compatible server's key, bound to the address it is typed for. */
  localSetKey: (url: string, key: string) => callOrThrow<void>("local_set_key", { url, key }),

  // ── Skills and plugins of Anthropic's Directory (src-tauri/src/directory.rs) ─
  /** The departments of skills or plugins, most entries first. */
  directoryCategories: (kind: DirKind) => callOrThrow<DirCategory[]>("directory_categories", { kind }),
  /** The most used entries of one department. */
  directorySection: (kind: DirKind, category: string) => callOrThrow<DirEntry[]>("directory_section", { kind, category }),
  /** Skills or plugins of the whole Directory matching `query`, best match first. */
  directorySearch: (kind: DirKind, query: string) => callOrThrow<DirEntry[]>("directory_search", { kind, query }),
  /** claude.ai's connectors matching `query` that the Connectors page doesn't list. */
  connectorSearch: (query: string) => callOrThrow<DirConnector[]>("connector_search", { query }),
  /** Installs a Directory entry for Claude Code (`claude plugin install`, user scope). */
  pluginInstall: (id: string) => callOrThrow<void>("plugin_install", { id }),
  pluginUninstall: (id: string) => callOrThrow<void>("plugin_uninstall", { id }),

  // ── Skills and plugins added by hand (src-tauri/src/addons.rs) ─────────────
  /** A file (or a folder) picked in a dialog: one `addonInspect` may then look inside. */
  addonPick: (folder: boolean) => callOrThrow<string | null>("addon_pick", { folder }),
  /** A picked or dropped path, copied and looked inside; nothing is installed yet. */
  addonInspect: (path: string) => callOrThrow<AddonPreview>("addon_inspect", { path }),
  /** A marketplace's link, added by Claude Code; its plugins come back to install one by one. */
  addonAddMarketplace: (link: string) => callOrThrow<AddonPreview>("addon_add_marketplace", { link }),
  /** What was looked inside, installed; `trust`: it may run what it runs. Resolves to the /commands it brought. */
  addonInstall: (id: string, trust: boolean) => callOrThrow<string[]>("addon_install", { id, trust }),
  /** One plugin of a marketplace that was looked inside or added. */
  addonInstallFrom: (id: string, plugin: string, trust: boolean) =>
    callOrThrow<string[]>("addon_install_from", { id, plugin, trust }),
  /** `refresh`: the marketplaces are fetched again first, to know what is newer (a few seconds). */
  pluginsInstalled: (refresh = false) => callOrThrow<InstalledPlugin[]>("plugins_installed", { refresh }),
  /** On, off, update or uninstall an installed plugin: by its `name@marketplace`, in its scope (and project). */
  pluginAction: (p: Pick<InstalledPlugin, "id" | "scope" | "project">, action: "enable" | "disable" | "update" | "uninstall") =>
    callOrThrow<void>("plugin_action", { id: p.id, action, scope: p.scope, project: p.project || null }),
  /** The user's own skills and commands (~/.claude/skills, ~/.claude/commands). */
  skillsMine: () => callOrThrow<MySkill[]>("skills_mine"),
  skillRemove: (name: string, kind: MySkill["kind"]) => callOrThrow<void>("skill_remove", { name, kind }),
  /** Writes a new skill; resolves to its name, now a /command. */
  skillCreate: (form: NewSkill) => callOrThrow<string>("skill_create", { form }),

  // ── Connectors: Claude Code's MCP servers (src-tauri/src/mcp.rs) ──────────
  /** The catalog alone, at once (every state "missing"). */
  mcpCatalog: async () => (await call<McpEntry[]>("mcp_catalog")) ?? [],
  /** The catalog with each service's state, then the other configured servers (`claude mcp list`). */
  mcpStatus: () => callOrThrow<McpEntry[]>("mcp_status"),
  /** Signs Claude Code in to a catalog service in the browser; resolves once it is done. `again`: Re-auth. */
  mcpConnect: (id: string, again: boolean) => callOrThrow<void>("mcp_connect", { id, again }),
  /** Ends the sign-in under way. */
  mcpCancel: () => call<void>("mcp_cancel"),

  approvalDecision: (requestId: string, decision: "allow" | "deny") =>
    call<void>("approval_decision", { requestId, decision }),
  /** "The card is up" — until this lands the relay only waits a moment. */
  approvalAck: (requestId: string) => call<void>("approval_ack", { requestId }),
  /** Answers a question Claude Code asked: question text → chosen label. */
  approvalAnswer: (requestId: string, answers: Record<string, string | string[]>) =>
    call<void>("approval_answer", { requestId, answers }),

  /** "Nobody can act on this" — Claude Code asks in the terminal right away. */
  approvalDecline: (requestId: string) => call<void>("approval_decline", { requestId }),

  // ── Claude Code projects and sessions (src-tauri/src/code.rs) ─────────────
  /** The folders under the Projects root, most recent work first. */
  codeProjects: async () => (await call<CodeProject[]>("code_projects")) ?? [],
  /** Opens a native folder picker for the Projects root; returns the chosen path, or null if cancelled. */
  codePickProjectsFolder: () => callOrThrow<string | null>("code_pick_projects_folder"),
  /** Creates a folder under the Projects root and returns it (code.rs new_project). */
  codeNewProject: (name: string) => callOrThrow<CodeProject>("code_new_project", { name }),
  codeSessions: (project: string) => callOrThrow<CodeSession[]>("code_sessions", { project }),
  codeMessages: (project: string, session: string) =>
    callOrThrow<CodeMessage[]>("code_messages", { project, session }),
  /** What the `/` menu offers in a project, as Claude Code lists it (a second or two); null: no project's (Settings). */
  codeCommands: (project: string | null) => callOrThrow<SlashCommand[]>("code_commands", { project }),
  /** A conversation's totals as Claude Code keeps them (code.rs usage); null session: the newest with some. */
  codeUsage: (project: string | null, session: string | null) =>
    callOrThrow<SessionUsage | null>("code_usage", { project, session }),
  /** Whether Claude Code is mid-turn in a session (at work, or waiting on the user): code.rs turn_open. */
  codeTurnOpen: (project: string, session: string) => callOrThrow<boolean>("code_turn_open", { project, session }),
  /** /usage: Settings → Claude Code, its Usage on that conversation. */
  openSettingsUsage: (project: string | null, session: string | null) =>
    call<void>("open_settings_usage", { project, session }),
  /** /memory: opens the project's CLAUDE.md files in VS Code; resolves to how many. */
  codeMemory: (project: string) => callOrThrow<number>("code_memory", { project }),
  /** Settings → Skills → Use: the panel opens with `text` (a command) typed, not sent. */
  panelUse: (text: string) => callOrThrow<void>("panel_use", { text }),
  /** Names a session as Claude Code's rename does; resolves to the name as kept. */
  codeRenameSession: (project: string, session: string, name: string) =>
    callOrThrow<string>("code_rename_session", { project, session, name }),
  /** Sends a session (its file and its folder) to the Recycle Bin. */
  codeDeleteSession: (project: string, session: string) =>
    callOrThrow<void>("code_delete_session", { project, session }),
  /** The buddy's terminal (terminal.rs): Claude Code in a real console; `terminal-output` / `terminal-exit` follow. */
  terminalOpen: (project: string, session: string | null, cols: number, rows: number) =>
    callOrThrow<number>("terminal_open", { project, session, cols, rows }),
  terminalWrite: (id: number, data: string) => call<void>("terminal_write", { id, data }),
  terminalResize: (id: number, cols: number, rows: number) => call<void>("terminal_resize", { id, cols, rows }),
  terminalClose: (id: number) => call<void>("terminal_close", { id }),
  /** Starts (session null) or continues a conversation; `code-run` events follow.
   *  `attachments`: inbox paths (ingestFile, pasteFile) the prompt comes with. */
  codeSend: (project: string, session: string | null, prompt: string, options: CodeRunOptions, attachments: string[] = []) =>
    callOrThrow<number>("code_send", { project, session, prompt, options, attachments }),
  /** A message for a run at work, read at its next step; false when the run takes no more. */
  codeSay: (run: number, prompt: string, attachments: string[] = []) =>
    callOrThrow<boolean>("code_say", { run, prompt, attachments }),
  codeStop: (run: number) => call<void>("code_stop", { run }),
  /** An edition's page calls one of the MCP tools its build names, through Claude Code (edition.rs). */
  editionMcpCall: (tool: string, args: Record<string, unknown> = {}) =>
    callOrThrow<EditionCall>("edition_mcp_call", { tool, arguments: args }),
  /** Signs Claude Code in to one of the MCP servers the edition's build names (the browser opens); resolves when done. */
  editionMcpLogin: (server: string) => callOrThrow<void>("edition_mcp_login", { server }),
  /** A plugin's pane asks its run (code.rs `ui`): `ui_render`, `ui_press`, `ui_input`, `ui_select`, `ui_close`… */
  codeUi: <T = unknown>(run: number, request: Record<string, unknown>) => callOrThrow<T>("code_ui", { run, request }),
  /** Writes a pasted file into the inbox. The bytes go as they are; `name` must be plain ASCII. */
  pasteFile: (name: string, bytes: Uint8Array) => {
    if (!IS_TAURI) return Promise.reject(new Error("not running inside Buddybara"));
    return invoke<DroppedFile>("paste_file", bytes, { headers: { "x-file-name": name } });
  },

  // ── Files and secrets ────── ──────────────────────────────────────────────────
  /** Copies a dropped file into the inbox. */
  ingestFile: (path: string) => callOrThrow<DroppedFile>("ingest_file", { path }),
  /** Only ever tells you whether a key exists — never its value. */
  secretPresent: (key: string) => call<boolean>("secret_present", { key }),
  secretSet: (key: string, value: string) => callOrThrow<void>("secret_set", { key, value }),

  // ── His own picture (src-tauri/src/skin.rs) ──────────────────────────────────
  /** Keeps a picture for the desktop Buddybara (a PNG the page scaled); every window hears `skin-changed`. */
  skinSave: (png: Uint8Array) => {
    if (!IS_TAURI) return Promise.reject(new Error("not running inside Buddybara"));
    return invoke<void>("skin_save", png);
  },
  /** Back to the capybara. */
  skinRemove: () => callOrThrow<void>("skin_remove"),
  /** The picture's bytes: empty when he is the capybara. */
  skinGet: () => call<ArrayBuffer>("skin_get"),
  /** The pictures to pick from: the PNGs of the skins folder, by name. */
  skinLibrary: () => call<SkinLibrary>("skin_library"),
  /** One of them, by name: its bytes, empty when it is gone. */
  skinLibraryGet: (name: string) => call<ArrayBuffer>("skin_library_get", { name }),
  /** The skins folder in the file manager (made if it isn't there yet). */
  skinLibraryOpen: () => callOrThrow<void>("skin_library_open"),

  // ── Buddybara on the desktop (src-tauri/src/desktop.rs) ───────────────────────
  desktopInfo: () => call<DesktopInfo>("desktop_buddybara_info"),
  /** A drag started on the desktop Buddybara; resolves to his top-left corner. */
  desktopDragBegin: () => call<[number, number] | null>("desktop_buddybara_drag_begin"),
  /** X11: top-left corner, physical pixels. */
  desktopDragMove: (x: number, y: number) => call<void>("desktop_buddybara_drag_move", { x, y }),
  desktopDragEnd: (x: number, y: number) => call<void>("desktop_buddybara_drag_end", { x, y }),
  /** From the island to his spot. False: no spot on any connected display.
   *  `anywhere`: the first-visit corner then, rather than staying home. */
  desktopFlyOut: (anywhere = false) => call<boolean>("desktop_buddybara_fly_out", { anywhere }),
  /** Asleep, the cursor poll stops. */
  desktopSetAsleep: (asleep: boolean) => call<void>("desktop_buddybara_set_asleep", { asleep }),
  /** Buddy mode, his minimize button: off the screen until Buddybara is started again. */
  desktopPutAway: () => call<void>("desktop_buddybara_put_away"),
  /** Buddy mode: where the panel's funnel meets him, in the panel window's pixels (null: off screen). */
  desktopAnchor: () => call<[number, number] | null>("desktop_buddybara_anchor"),

};

/** How the desktop Buddybara's window works here (platform::DesktopMode). */
export type DesktopMode = "poll" | "window" | "layer" | "off";

export interface SkinLibrary {
  /** The skins folder. */
  dir: string;
  /** Its PNGs' names (without ".png"), in the order to show them. */
  names: string[];
}

export interface DesktopInfo {
  mode: DesktopMode;
  /** He was on the desktop when the app last quit. */
  onDesktop: boolean;
  /** His window is on screen now (a page loading late still learns to draw). */
  shown: boolean;
  /** Side of his window, logical pixels (Settings → Customization's size). */
  side: number;
}

/** An event for one window only (island ⇄ desktop Buddybara). Never throws. */
export async function emitToWindow(label: string, event: string, payload?: unknown) {
  if (!IS_TAURI) return;
  try {
    await emitTo(label, event, payload);
  } catch (err) {
    console.error(`[buddybara] emit ${event} failed`, err);
  }
}

export interface DroppedFile {
  name: string;
  path: string;
  size: number;
}

export interface HookStatus {
  installed: boolean;
  /** Buddybara's status line relay (plan usage) is the status line in settings.json. */
  planRelayInstalled: boolean;
  settingsPath: string;
  hookPath: string;
  hookReady: boolean;
}

export type DirKind = "skills" | "plugins";

/** A department of the Directory and how many entries it has (directory.rs Category). */
export interface DirCategory {
  id: string;
  count: number;
}

/** A skill or plugin of the Directory (directory.rs Entry). */
export interface DirEntry {
  id: string;
  name: string;
  summary: string;
  publisher: string;
  /** "anthropic" | "partner" | "community" */
  tier: string;
  skills: number;
  commands: number;
  agents: number;
  hooks: number;
  servers: number;
  /** Claude Code knows how to install it. */
  installable: boolean;
  installed: boolean;
}

/** A connector of claude.ai's directory (directory.rs Connector). */
export interface DirConnector {
  name: string;
  summary: string;
  /** Its page on claude.ai, where it is switched on. */
  page: string;
}

/** A model a chat provider offers (chat.rs ModelInfo). */
export interface ModelInfo {
  id: string;
  label: string;
}

/** What Connect found at a model server's address (local_chat.rs Connected). */
export interface LocalConnected {
  url: string;
  models: string[];
  loopback: boolean;
}

/** The text so far of a streamed answer (chat.rs Delta). */
export interface ChatDelta {
  run: number;
  text: string;
}

/** One `integration` event (integrations.rs IntegrationUpdate). */
export interface IntegrationUpdate {
  /** "integration_stripe", "integration_github"… */
  id: string;
  data: Record<string, unknown>;
  error: string | null;
  /** Set only when something new happened: a deploy, a payment, a workflow run. */
  event: { success: boolean; label: string; detail: string | null } | null;
}

/** An agent other than Claude Code, as Settings → Agents shows it (agents.rs AgentStatus). */
export interface AgentHookStatus {
  /** The `--agent` name. */
  id: string;
  name: string;
  installed: boolean;
  /** The file (or files, one per line) Buddybara writes. */
  path: string;
  hookReady: boolean;
  /** The panel can allow or deny this agent's permission requests. */
  approvals: boolean;
  /** What to do once it is written. */
  note: string;
}

export interface AgentHookPlan {
  diff: string;
  /** Where each existing file is copied first, one per line; "" when none. */
  backup: string;
  path: string;
  fingerprint: string;
}

/** One MCP server as Settings → Connectors shows it (mcp.rs Entry). */
export interface McpEntry {
  /** The catalog id, or the server's own name for the others. */
  id: string;
  name: string;
  state: "connected" | "needsAuth" | "pending" | "failed" | "disabled" | "missing";
  /** "work" | "design" | "dev" | "business", or "other" outside the catalog. */
  group: string;
  /** In the catalog: it has an Auth button. */
  catalog: boolean;
  /** Signed in on claude.ai rather than from here. */
  claudeAi: boolean;
}

export interface HookPreview {
  diff: string;
  backup: string;
  settingsPath: string;
  /** Hand back to hooksApply so only the reviewed diff is ever written. */
  fingerprint: string;
}

/** Same as `call`, but surfaces the error so the UI can show what went wrong. */
async function callOrThrow<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!IS_TAURI) throw new Error("not running inside Buddybara");
  return invoke<T>(cmd, args);
}

export interface DragDropPayload {
  type: "enter" | "over" | "drop" | "leave";
  paths?: string[];
}

interface WebView2Bridge {
  postMessageWithAdditionalObjects(message: unknown, objects: ArrayLike<unknown>): void;
}

/**
 * Hands dropped File objects to Rust, which answers the island with their real
 * paths as a `file-drag` drop (webview_drop.rs). False without WebView2.
 */
export function postDroppedFiles(files: FileList): boolean {
  const webview = (window as unknown as { chrome?: { webview?: WebView2Bridge } }).chrome?.webview;
  if (!webview) return false;
  webview.postMessageWithAdditionalObjects("buddybara-file-drop", files);
  return true;
}

/**
 * Files dragged onto the island. Only reaches us when the window takes the mouse.
 *
 * On Windows WebView2 takes the drop itself, as in Edge — Tauri's drop handling
 * never sees drags from the classic Explorer folder view (see
 * src-tauri/src/webview_drop.rs). Enter/over/leave come straight from the page;
 * the drop hands the File objects to Rust, which answers with their real paths
 * as a `file-drag` event. Elsewhere (Linux) Tauri's own drag events still do it.
 */
export async function onDragDrop(handler: (e: DragDropPayload) => void) {
  if (!IS_TAURI) return () => {};
  const webview = (window as unknown as { chrome?: { webview?: WebView2Bridge } }).chrome?.webview;
  if (!webview) {
    return getCurrentWebview().onDragDropEvent((event) => {
      handler(event.payload as DragDropPayload);
    });
  }
  const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files") ?? false;
  // dragenter/dragleave fire for every element crossed; only the outermost pair counts.
  let depth = 0;

  const onEnter = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (depth++ === 0) handler({ type: "enter" });
  };
  const onOver = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    // Without this WebView2 refuses the drop — or navigates to the file.
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    handler({ type: "over" });
  };
  const onLeave = (e: DragEvent) => {
    if (!hasFiles(e) || depth === 0) return;
    if (--depth === 0) handler({ type: "leave" });
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    depth = 0;
    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) {
      handler({ type: "drop", paths: [] });
      return;
    }
    webview.postMessageWithAdditionalObjects("buddybara-file-drop", files);
  };

  window.addEventListener("dragenter", onEnter);
  window.addEventListener("dragover", onOver);
  window.addEventListener("dragleave", onLeave);
  window.addEventListener("drop", onDrop);
  const unlisten = await listen<DragDropPayload>("file-drag", (e) => handler(e.payload));
  return () => {
    window.removeEventListener("dragenter", onEnter);
    window.removeEventListener("dragover", onOver);
    window.removeEventListener("dragleave", onLeave);
    window.removeEventListener("drop", onDrop);
    unlisten();
  };
}

export async function onEvent<T>(name: string, handler: (payload: T) => void) {
  if (!IS_TAURI) return () => {};
  return listen<T>(name, (e) => handler(e.payload));
}
