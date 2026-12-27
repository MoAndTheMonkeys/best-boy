import { backupModel, modelName, route } from "./models";
import { call } from "../core/backend";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export type EngineUpdate =
  | { kind: "session"; id: string; model?: string; requested?: boolean }
  | { kind: "text"; text: string }
  | { kind: "tool"; id: string; name: string; detail: string; input: Record<string, unknown> }
  | { kind: "toolResult"; id: string; error: boolean; text: string }
  | { kind: "done"; text: string; error: string | null };

const TOOL_WORDS: Record<string, string> = {
  desk_status: "Checking the sources",
  board_read: "Reading the board",
  done_history: "Reading what you closed",
  contacts_find: "Looking up",
  doc_find: "Searching your files for",
  doc_read: "Reading",
  doc_links: "Following links from",
  mail_recent: "Reading new mail",
  mail_read: "Reading a message",
  mail_find: "Searching your mail for",
  jobs_list: "Reading the jobs",
  card_propose: "Adding a card:",
  card_note: "Adding a note",
  card_brief: "Writing the five answers",
  card_update: "Updating the card",
  draft_save: "Writing a draft for",
  reminder_set: "Setting a reminder",
};

export function toolLine(name: string, input: Record<string, unknown>): { name: string; detail: string } {
  const short = name.replace(/^mcp__bestboy__/, "");
  const arg = short === "card_note" ? "" : input.query ?? input.path ?? input.title ?? input.to ?? input.since ?? "";
  return { name: short, detail: `${TOOL_WORDS[short] ?? short} ${String(arg)}`.trim() };
}

export function parseStreamLine(line: string): EngineUpdate[] {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(line);
  } catch {
    return [];
  }
  const out: EngineUpdate[] = [];
  if (m.type === "thread.started") {
    const model = typeof m.model === "string" ? m.model : undefined;
    return [{ kind: "session", id: "", model: model ?? "GPT-6.3 Astra", requested: !model }];
  }
  if (m.type === "turn.completed") return [{kind:"done",text:"",error:null}];
  if (m.type === "turn.failed") return [{kind:"done",text:"",error:String((m.error as {message?:string})?.message || "Astra failed")}];
  if (m.type === "item.started" || m.type === "item.completed") {
    const call = m.item as { type: string; id: string; server: string; tool: string; arguments: Record<string, unknown>; status: string; result?: { content?: { text?: string }[]; isError?: boolean } };
    if (call?.type === "mcp_tool_call" && call.server === "bestboy") {
      const input = call.arguments ?? {};
      if (m.type === "item.started") return [{ kind: "tool", id: call.id, ...toolLine(call.tool, input), input }];
      return [{ kind: "toolResult", id: call.id, error: call.status !== "completed" || !!call.result?.isError, text: call.result?.content?.map(c => c.text ?? "").join("") ?? "" }];
    }
  }
  if (m.type === "item.completed") {
    const item = m.item as {type:string;text:string};
    if (item?.type === "agent_message") return [{kind:"text",text:item.text}];
  }
  if (m.type === "system" && m.subtype === "init" && typeof m.session_id === "string") {
    out.push({ kind: "session", id: m.session_id, model: typeof m.model === "string" ? m.model : undefined });
  } else if (m.type === "assistant") {
    const reported = (m.message as { model?: unknown })?.model;
    if (typeof reported === "string" && reported && reported !== "<synthetic>") out.push({ kind: "session", id: "", model: reported });
    const content = ((m.message as { content?: unknown[] })?.content ?? []) as Record<string, unknown>[];
    for (const c of content) {
      if (c.type === "text" && typeof c.text === "string") out.push({ kind: "text", text: c.text });
      if (c.type === "tool_use") {
        const input = (c.input ?? {}) as Record<string, unknown>;
        out.push({ kind: "tool", id: String(c.id ?? ""), ...toolLine(String(c.name), input), input });
      }
    }
  } else if (m.type === "user") {
    const content = ((m.message as { content?: unknown[] })?.content ?? []) as Record<string, unknown>[];
    for (const c of content) {
      if (c.type !== "tool_result") continue;
      const text =
        typeof c.content === "string"
          ? c.content
          : Array.isArray(c.content)
            ? c.content.map((b: { text?: string }) => b.text ?? "").join("")
            : "";
      out.push({ kind: "toolResult", id: String(c.tool_use_id ?? ""), error: c.is_error === true, text });
    }
  } else if (m.type === "result") {
    out.push({
      kind: "done",
      text: typeof m.result === "string" ? m.result : "",
      error: m.is_error ? String(m.result ?? m.subtype ?? "error") : null,
    });
  }
  return out;
}

export class Engine {
  private readonly sessionKey: string;
  private run: string | null = null;
  private stopped: string | null = null;

  constructor(private readonly thread: string, private readonly isolated = false) {
    this.sessionKey = `engine.session.${thread}`;
  }

  reset() {
    if (!this.isolated) localStorage.removeItem(this.sessionKey);
  }

  async send(prompt: string, onUpdate: (u: EngineUpdate) => void): Promise<void> {
    const run = `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this.run = run;
    const unlisten: UnlistenFn[] = [];
    try {
      const selection = route(this.thread);
      const backup = !this.isolated && selection.model && backupModel(this.thread);
      if (backup && await call<boolean>("backup_needed", { primary: selection.model, backup })) {
        if (this.stopped === run) return;
        const detail = modelName(selection.model) + " unavailable. Using " + modelName(backup) + " for this request.";
        onUpdate({ kind: "tool", id: run, name: "backup", detail, input: {} });
        selection.model = backup;
      }
      if (this.stopped === run) return;
      const routeKey = "route.last." + this.thread;
      const selected = JSON.stringify(selection);
      if (localStorage.getItem(routeKey) !== selected) this.reset();
      if (!this.isolated) localStorage.setItem(routeKey, selected);
      const resume = this.isolated ? null : localStorage.getItem(this.sessionKey);
      let gotResult = false;
      await new Promise<void>((resolve, reject) => {
        Promise.all([
          listen<{ run: string; line: string }>("engine-line", (e) => {
            if (e.payload.run !== run) return;
            for (const u of parseStreamLine(e.payload.line)) {
              if (u.kind === "session" && !this.isolated && u.id) {
                localStorage.setItem(this.sessionKey, u.id);
              }
              if (u.kind === "done") {
                gotResult = true;
                if (resume && u.error && this.stopped !== run) this.reset();
              }
              onUpdate(u);
            }
          }),
          listen<{ run: string; code: number | null; stderr: string }>("engine-done", (e) => {
            if (e.payload.run !== run) return;
            if (!gotResult) {
              const error =
                this.stopped === run || e.payload.code === 0 ? null : e.payload.stderr.trim() || `The assistant stopped (exit ${e.payload.code ?? "killed"})`;
              if (resume && error && this.stopped !== run) this.reset();
              onUpdate({ kind: "done", text: "", error });
            }
            resolve();
          }),
        ])
          .then((u) => {
            unlisten.push(...u);
            if (this.stopped === run) return resolve();
            return invoke("chat_send", { ask: { run, prompt, session: resume, thread: this.thread, isolated: this.isolated, ...selection } })
              .then(() => this.stopped === run ? invoke<void>("chat_stop", { run }) : undefined);
          })
          .catch(reject);
      });
    } finally {
      unlisten.forEach((u) => u());
      if (this.run === run) this.run = null;
    }
  }

  async stop() {
    if (!this.run) return;
    this.stopped = this.run;
    await invoke("chat_stop", { run: this.run });
  }
}
