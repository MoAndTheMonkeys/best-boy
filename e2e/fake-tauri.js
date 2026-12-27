(() => {
  const callbacks = new Map();
  const listeners = new Map();
  let next = 1;
  window.__calls = [];

  const emit = (event, payload) => {
    for (const id of listeners.get(event) ?? []) callbacks.get(id)?.({ event, id, payload });
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const DEFAULT = [
    {
      match: "draft",
      steps: [
        { tool: "contacts_find", input: { query: "Sara" } },
        { tool: "draft_save", input: { channel: "message", to: ["Sara Haddad"], text: "مرحبا سارة، النسخة الرابعة جاهزة الليلة.\nThe v4 plan follows in the morning.", project: "Harbour Garden" } },
        { say: "The draft is on the board under Drafts. Copy it into Sara's chat; you press Send there." },
      ],
    },
    { match: "", steps: [{ tool: "board_read", input: {} }, { say: "Two things first: **the tomato seedlings**, then the stone for the path." }] },
  ];

  async function play(run, prompt) {
    const replies = window.__DEMO__?.replies ?? DEFAULT;
    const r = replies.find((x) => prompt.toLowerCase().includes(x.match)) ?? DEFAULT[DEFAULT.length - 1];
    const line = (m) => emit("engine-line", { run, line: JSON.stringify(m) });
    line({ type: "system", subtype: "init", session_id: "sess-test" });
    for (const s of r.steps) {
      await sleep(s.wait ?? window.__DEMO__?.pace ?? 60);
      if (s.say) line({ type: "assistant", message: { content: [{ type: "text", text: s.say }] } });
      if (s.tool) {
        const id = `toolu_${next++}`;
        line({ type: "assistant", message: { content: [{ type: "tool_use", id, name: `mcp__bestboy__${s.tool}`, input: s.input }] } });
        const res = window.__mcp ? await window.__mcp(s.tool, s.input) : { error: false, text: "" };
        line({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, is_error: res.error, content: res.text }] } });
      }
    }
    line({ type: "result", subtype: "success", is_error: false, result: "done", session_id: "sess-test" });
    emit("engine-done", { run, code: 0, stderr: "" });
  }

  const local = {
    chat_send: ({ run, prompt }) => {
      void play(run, prompt);
      return null;
    },
    chat_stop: ({ run }) => emit("engine-done", { run, code: null, stderr: "" }),
    call: async ({ cmd, args }) => {
      const r = await (await fetch(window.__BRIDGE__, { method: "POST", body: JSON.stringify({ cmd, args }) })).json();
      if (!r.ok) throw r.error;
      return r.value;
    },
    update_check: () => window.__UPDATE__?.version ?? null,
    update_install: () => {
      if (window.__UPDATE__.refusal) throw window.__UPDATE__.refusal;
      return new Promise(() => {});
    },
    "plugin:event|listen": ({ event, handler }) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(handler);
      return handler;
    },
    "plugin:event|unlisten": ({ event, eventId }) => {
      listeners.get(event)?.delete(eventId);
      return null;
    },
  };

  window.__TAURI_INTERNALS__ = {
    transformCallback: (cb) => {
      const id = next++;
      callbacks.set(id, cb);
      return id;
    },
    unregisterCallback: (id) => callbacks.delete(id),
    invoke: async (cmd, given) => {
      const args = given?.ask ?? given;
      window.__calls.push(cmd === "call" ? { cmd: args.cmd, args: args.args } : { cmd, args });
      const f = local[cmd];
      if (!f) throw new Error(`fake: no command ${cmd}`);
      return f(args ?? {});
    },
    convertFileSrc: (p) => `/@fs${p}`,
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: (event, id) => listeners.get(event)?.delete(id),
  };
})();
