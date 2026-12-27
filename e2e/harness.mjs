import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { createServer as netServer } from "node:net";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "playwright";
import { fixtureBoard } from "./fixture.mjs";
import { startMail } from "./mail-server.mjs";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const binary = join(root, "src-tauri/target/debug/best-boy");

export const freePort = () =>
  new Promise((resolve) => {
    const s = netServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

export async function startRig({ fill, mail, agent = false, env = {}, viewport = { width: 1440, height: 900 }, theme, scale = 1 } = {}) {
  if (spawnSync("cargo", ["build", "--manifest-path", join(root, "src-tauri/Cargo.toml")], { stdio: "inherit" }).status !== 0) throw new Error("Native build failed");
  const { tmp, desk, nativeEnv } = fixtureEnvironment({ fill, env });
  const port = await freePort();
  const bridge = spawn(binary, ["--bridge", String(port)], { env: nativeEnv, stdio: ["ignore", "ignore", "pipe"] });
  process.once("exit", () => bridge.kill());
  await new Promise((resolve, reject) => {
    bridge.stderr.on("data", (b) => String(b).includes("bridge on") && resolve());
    bridge.on("exit", (c) => reject(new Error(`bridge exited ${c}`)));
  });
  const url = `http://127.0.0.1:${port}`;
  const call = async (cmd, args = {}) => {
    const r = await (await fetch(url, { method: "POST", body: JSON.stringify({ cmd, args }) })).json();
    if (!r.ok) throw new Error(r.error);
    return r.value;
  };
  await call("set_config", { workspace: desk });
  const post = mail ? await startMail(mail) : null;
  if (post) await call("mail_connect", { address: post.address, password: post.password, server: post.server });
  const helper = agent ? spawn(binary, ["--agent"], { env: nativeEnv, stdio: "ignore" }) : null;

  const mcp = (name, args) =>
    new Promise((resolve) => {
      const p = spawn(binary, ["--mcp", "--role", "foreground"], { env: nativeEnv });
      let out = "";
      p.stdout.on("data", (b) => {
        out += b;
        const line = out.split("\n").slice(0, -1).find((l) => l.includes('"id":2'));
        if (line) {
          p.kill();
          const r = JSON.parse(line).result;
          resolve({ error: !!r?.isError, text: r?.content?.[0]?.text ?? "" });
        }
      });
      p.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "rig", version: "0" } } })}\n`);
      p.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } })}\n`);
    });

  const vitePort = await freePort();
  const server = await createServer({ root, cacheDir: join(tmp, "vite"), server: { port: vitePort, strictPort: true, fs: { strict: false } }, logLevel: "error" });
  await server.listen();
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport, colorScheme: theme ?? "light", deviceScaleFactor: scale });
  const page = await context.newPage();
  const opened = Date.now();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.exposeFunction("__mcp", mcp);
  await page.addInitScript(`window.__BRIDGE__ = ${JSON.stringify(url)};`);
  await page.addInitScript({ path: join(root, "e2e/fake-tauri.js") });

  return {
    page,
    context,
    errors,
    call,
    mcp,
    desk,
    post,
    binary,
    env: nativeEnv,
    opened,
    appUrl: `http://localhost:${vitePort}/`,
    async close() {
      await context.close();
      await browser.close();
      await server.close();
      bridge.kill();
      helper?.kill();
      post?.close();
      rmSync(tmp, { recursive: true, force: true });
    },
  };
}

export function fixtureEnvironment({ fill, env } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), "best-boy-rig-"));
  const desk = join(tmp, "workspace");
  if (fill) fill(desk);
  else {
    cpSync(join(root, "fixtures/workspace"), desk, { recursive: true });
    writeFileSync(join(desk, "Best Boy/board.json"), fixtureBoard(root));
  }
  const nativeEnv = { ...process.env, BEST_BOY_DATA_DIR: join(tmp, "data"), BEST_BOY_DRY: "1", ...env };
  return { tmp, desk, nativeEnv };
}
