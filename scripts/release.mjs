import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const bundle = join(root, "src-tauri/target/release/bundle/macos");
const app = join(bundle, "Best Boy.app");

const { branch } = parseArgs({ options: { branch: { type: "string", default: "main" } } }).values;

const read = (cmd, args) => execFileSync(cmd, args, { cwd: root, encoding: "utf8" }).trim();
const show = (cmd, args, env = {}) => execFileSync(cmd, args, { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });
const stop = (why) => {
  console.error(why);
  process.exit(1);
};
const releaseOf = (tag) => JSON.parse(read("gh", ["release", "list", "--limit", "100", "--json", "tagName,isDraft"])).find((r) => r.tagName === tag);

if (process.platform !== "darwin") stop("Release from a Mac that holds the Apple signing identity.");
for (const name of ["TAURI_SIGNING_PRIVATE_KEY", "APPLE_SIGNING_IDENTITY"]) if (!process.env[name]) stop(`Set ${name}, as docs/RELEASING.md shows.`);
if (read("git", ["status", "--porcelain"])) stop("Commit or remove local changes first.");
read("git", ["fetch", "--quiet", "origin", branch]);
const commit = read("git", ["rev-parse", "HEAD"]);
if (commit !== read("git", ["rev-parse", `origin/${branch}`])) stop(`Check out the newest origin/${branch} first.`);

const version = JSON.parse(read("cargo", ["metadata", "--no-deps", "--format-version", "1", "--manifest-path", "src-tauri/Cargo.toml"])).packages[0].version;
const tag = `v${version}`;
const existing = releaseOf(tag);
if (existing && !existing.isDraft) stop(`${tag} is already published. Raise the version in src-tauri/Cargo.toml.`);

show("npx", ["tauri", "build", "--bundles", "app", "--config", JSON.stringify({ bundle: { createUpdaterArtifacts: true } })], { TAURI_SIGNING_PRIVATE_KEY_PASSWORD: "" });
show("node", ["e2e/package-check.mjs", join(app, "Contents/MacOS/best-boy")]);

const out = mkdtempSync(join(tmpdir(), "best-boy-release-"));
try {
  const archive = `Best-Boy-${version}-mac-arm64.app.tar.gz`;
  copyFileSync(join(bundle, "Best Boy.app.tar.gz"), join(out, archive));
  if (existing) show("gh", ["release", "delete", tag, "--yes"]);
  show("gh", ["release", "create", tag, join(out, archive), "--draft", "--target", commit, "--title", `Best Boy ${version}`, "--generate-notes"]);
  const release = JSON.parse(read("gh", ["release", "view", tag, "--json", "assets,body"]));
  const manifest = {
    version,
    notes: release.body,
    pub_date: new Date().toISOString(),
    platforms: {
      "darwin-aarch64": {
        url: `https://github.com/MoAndTheMonkeys/best-boy/releases/download/${tag}/${archive}`,
        signature: readFileSync(join(bundle, "Best Boy.app.tar.gz.sig"), "utf8"),
      },
    },
  };
  writeFileSync(join(out, "latest.json"), JSON.stringify(manifest, null, 2));
  show("gh", ["release", "upload", tag, join(out, "latest.json")]);
  show("gh", ["release", "edit", tag, "--draft=false", "--latest"]);
} finally {
  rmSync(out, { recursive: true, force: true });
  rmSync(bundle, { recursive: true, force: true });
}
console.log(`Published ${tag} from ${commit.slice(0, 7)}`);
