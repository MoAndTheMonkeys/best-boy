import { readFileSync, writeFileSync, existsSync, appendFileSync } from "node:fs";
import { createInterface } from "node:readline";
const [, , world, round, state] = process.argv;
const all = JSON.parse(readFileSync(world, "utf8"));
const msgs = all.messages.filter((m) => m.round <= +round);
const load = () => (existsSync(state) ? JSON.parse(readFileSync(state, "utf8")) : { cards: [] });
const save = (s) => writeFileSync(state, JSON.stringify(s, null, 1));
const str = { type: "string" };
const brief = { type: "object", properties: Object.fromEntries(["what", "why", "who", "stake", "when"].map((k) => [k, str])), required: ["what", "why", "who", "stake", "when"] };
const tools = {
  messages_read: [{ source: str }, [], "Every message from the connected sources, oldest first.", () => msgs.map((m) => ({ ...m, round: undefined }))],
  board_read: [{}, [], "The cards on the board, with their stories.", () => load().cards],
  card_add: [{ title: str, next: str, brief, due: str, message_ids: { type: "array", items: str } }, ["title", "next", "brief", "message_ids"], "Add one card for one matter. message_ids are the messages that show it.", (a) => { const s = load(); const c = { id: "c" + (s.cards.length + 1), state: "open", ...a, story: [], round: +round }; s.cards.push(c); save(s); return c.id; }],
  card_note: [{ card: str, text: str, from: str, relays: str, message_id: str }, ["card", "text"], "Add a story entry. `from` wrote it; `relays` is the other person whose words they pass on.", (a) => { const s = load(); const c = s.cards.find((x) => x.id === a.card); if (!c) throw Error("no such card"); c.story.push({ ...a, round: +round }); save(s); return "ok"; }],
  card_change: [{ card: str, next: str, brief, due: str }, ["card"], "Replace a card's next step, five answers or date.", ({ card, ...a }) => { const s = load(); const c = s.cards.find((x) => x.id === card); if (!c) throw Error("no such card"); Object.assign(c, a, { changed: +round }); save(s); return "ok"; }],
};
createInterface({ input: process.stdin }).on("line", (l) => {
  const { id, method, params } = JSON.parse(l);
  if (id === undefined) return;
  let result, error;
  if (method === "initialize") result = { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "desk", version: "0" } };
  else if (method === "tools/list") result = { tools: Object.entries(tools).map(([name, [properties, required, description]]) => ({ name, description, inputSchema: { type: "object", properties, required } })) };
  else if (method === "tools/call") { appendFileSync(state + ".log", params.name + "\n"); try { result = { content: [{ type: "text", text: JSON.stringify(tools[params.name][3](params.arguments ?? {})) }] }; } catch (e) { result = { isError: true, content: [{ type: "text", text: String(e) }] }; } }
  else error = { code: -32601, message: "no" };
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result, error }) + "\n");
});
