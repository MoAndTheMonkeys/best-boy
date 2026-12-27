import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { startRig } from "./harness.mjs";

const rig = await startRig();
try {
  const binary = process.argv[2] ?? "src-tauri/target/release/bundle/macos/Best Boy.app/Contents/MacOS/best-boy";
  execFileSync("codesign", ["--verify", "--deep", "--strict", resolve(binary, "../../..")], { stdio: "inherit" });
  await rig.call("overview");
  const ask = (method, params) => JSON.parse(execFileSync(binary, ["--mcp", "--role", "delegate"], { input: `${JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })}\n`, env: rig.env, encoding: "utf8", timeout: 10000 })).result;
  const tools = ask("tools/list", {}).tools.map((t) => t.name);
  assert.ok(tools.includes("board_read"));
  const writes = ["draft_save", "card_note", "card_brief", "card_propose", "card_update", "reminder_set", "sweep_record"];
  for (const name of writes) {
    assert.ok(!tools.includes(name), name);
    assert.equal(ask("tools/call", { name, arguments: {} }).isError, true, name);
  }
  assert.ok(ask("tools/call", { name: "board_read", arguments: {} }).content[0].text.includes("f-t1"));
  console.log(`ok   the packaged app is signed, reads the board and refuses a read-only step all ${writes.length} writes`);
} finally {
  await rig.close();
}
