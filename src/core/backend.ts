import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type { Board, CardView, DeskEvent, Note } from "./model";

export const call = <T>(cmd: string, args: Record<string, unknown> = {}) => invoke<T>("call", { cmd, args });

export const updateCheck = () => invoke<string | null>("update_check");
export const updateInstall = () => invoke<null>("update_install");

export const getConfig = () => call<string | null>("get_config");
export const setConfig = (workspace: string) => call<null>("set_config", { workspace });
export const defaultWorkspace = () => call<string>("default_workspace");
export const deskView = (rev?: string) => call<{ rev?: string; board?: Board; cards?: CardView[] }>("desk_view", { rev });
export const appendEvent = (e: DeskEvent) => call<null>("append_event", { line: JSON.stringify(e) });
export const doneHistory = () => call<{ items: DoneItem[] }>("done_history");
export const overview = () => call<Overview>("overview");
export const checkNow = () => call<string>("check_now");
export const jobRunNow = (id: string) => call<null>("job_run_now", { id });
export const reminderAdd = (at: string, text: string, card?: string) => call<Job>("reminder_add", { at, text, card });
export const jobCancel = (id: string) => call<null>("job_cancel", { id });
export const settingSet = (key: string, value: string) => call<null>("setting_set", { key, value });
export const mailBoxes = () => call<Mailbox[]>("mail_boxes");
export const mailConnect = (address: string, password: string, server: string) => call<Mailbox[]>("mail_connect", { address, password, server });
export const mailReadNow = () => call<string>("mail_read_now");
export const mailDisconnect = (address: string) => call<null>("mail_disconnect", { address });
export const auditList = (query: string) => call<AuditRow[]>("audit_list", { query });
export const chatHistory = (thread: string, before?: number) =>
  call<{ id: number; ts: string; role: string; text: string }[]>("chat_history", { thread, before });
export const chatSave = (role: string, text: string, thread: string) => call<number>("chat_save", { role, text, thread });
export const chatThreads = () => call<{ id: string; title: string; ts: string }[]>("chat_threads");
export const autonomousStart = (plan: { task: string; hours: number; every: number; runs: number }) => call<null>("autonomous_start", plan);
export const autonomousStop = () => call<null>("job_control", { id: "sweep", action: "pause" });
export const jobControl = (id: string, action: string) => call<null>("job_control", { id, action });
export const contacts = (query: string) => call<Person[]>("contacts", { query });
export const docFind = (query: string) => call<DocHit[]>("doc_find", { query });
export const openSource = (link: string) => call<string>("open_source", { link });
export const sweepNow = () => call<null>("sweep_now");
export const openEmail = (card: string) => call<string>("open_email", { card });
export const attachImage = (bytes: number[], ext: string) => call<string>("attach_image", { bytes, ext });
export const teamState = () => call<string | null>("team_state");
export const teamConnect = (code: string) => call<string | null>("team_connect", { code });
export const teamLeave = () => call<string | null>("team_leave");
export const teamCall = <T>(command: string, args: Record<string, unknown>) => call<T>("team_call", { command, args });
export const mcpSnippet = () => call<{ command: string; json: unknown; claudeCode: string }>("mcp_snippet");

export const fileSrc = (workspace: string, rel: string) => convertFileSrc(`${workspace}/${rel}`);

export interface DoneItem {
  id: string;
  at: string;
  title: string;
  body: string | null;
  project: string | null;
  kind: string;
  answer: string | null;
  due: string | null;
  onTime: boolean | null;
  since: string | null;
  notes: Note[];
  images: string[];
  source: string;
}

export interface Source {
  id: string;
  title: string;
  state: "ok" | "warn" | "bad" | "off";
  summary: string;
  checked: string;
  verified_through: string | null;
  missing: string | null;
  need: string | null;
  window_from: string | null;
  window_to: string | null;
}

export const needsFix = (s: Source) => s.state === "bad" || s.state === "warn";

export interface Job {
  runCount: number;
  id: string;
  title: string;
  kind: "recurring" | "once";
  everyMin: number | null;
  at: string | null;
  enabled: boolean;
  lastRun: string | null;
  nextRun: string | null;
  state: string;
  lastResult: string | null;
  createdBy: string;
  detail: string | null;
}

export interface Session {
  task: string;
  started: string;
  runs: number;
  done: number;
}

export interface Overview {
  summary: "ok" | "warn" | "bad" | "off";
  autonomous: boolean;
  autonomousUntil: string | null;
  session: Session;
  chatModel: string;
  automationEngine: Source;
  chatGlossary: string;
  ownerName: string;
  ownerVoice: string;
  agent: { lastBeat: string; pid: number; detail: string } | null;
  sources: Source[];
  jobs: Job[];
  sweepCutoffs: {
    channel: string;
    through: string;
    at: string;
    notCovered: string;
  }[];
  leave: {
    onPower: boolean;
    sleepMinutes: number | null;
    agentAlive: boolean;
    agentBeatSecondsAgo: number | null;
    agentVersion: string | null;
    lidNote: string;
  };
  version: string;
  sweepsToday: number;
  sweepEvery: number;
  externalWrites: boolean;
  lastSweep: string | null;
  runs: {
    job_id: string;
    started: string;
    ended: string | null;
    ok: boolean | null;
    summary: string | null;
  }[];
  index?: {
    files: number;
    local: number;
    notes: number;
    links: number;
    last_run: string | null;
  };
}

export interface Mailbox {
  address: string;
  messages: number;
  first: string | null;
  newest: string | null;
  readAt: string | null;
  error: string | null;
}

export interface AuditRow {
  id: number;
  ts: string;
  actor: string;
  tool: string;
  args: string;
  result: string;
  docs: string[];
}

export interface Person {
  name: string;
  email: string;
  messages: number;
  last: string;
}

export interface DocHit {
  path: string;
  name: string;
  project: string;
  title: string | null;
  modified: string;
  local: boolean;
  why: string;
}

export const workflowSave = (thread: string, value: string) => call<null>("workflow_save", { thread, value });
export const workflowLoad = (thread: string) => call<string | null>("workflow_load", { thread });
