import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const [world = "garden", model = "sonnet"] = process.argv.slice(2);
const out = join(here, "out", `${world}-${model}`);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const { person, messages } = JSON.parse(readFileSync(join(here, `${world}.json`), "utf8"));
const state = join(out, "board.json");
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC|CLAUDE)/.test(k)));

for (const round of new Set(messages.map((m) => m.round))) {
  const config = join(out, "mcp.json");
  writeFileSync(config, JSON.stringify({ mcpServers: { desk: { command: process.execPath, args: [join(here, "server.mjs"), join(here, `${world}.json`), String(round), state] } } }));
  await new Promise((done, fail) => {
    const child = execFile("claude", ["-p", `Bring the board up to date for ${person}.`, "--append-system-prompt", readFileSync(join(here, "guide.md"), "utf8"), "--output-format", "json", "--strict-mcp-config", "--mcp-config", config, "--tools", "", "--allowedTools", "mcp__desk", "--max-turns", "30", "--model", model], { env, cwd: out, timeout: 180_000 }, (error) => (error ? fail(error) : done()));
    child.stdin.end();
  });
}
execFile(process.execPath, [join(here, "score.mjs"), world, state], (error, stdout, stderr) => {
  process.stdout.write(stdout + stderr);
  process.exitCode = error ? 1 : 0;
});
