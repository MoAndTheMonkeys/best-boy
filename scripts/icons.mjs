import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const master = readFileSync(join(root, "icon.svg"), "utf8");
const work = mkdtempSync(join(tmpdir(), "bestboy-icons-"));
const SMALL_UP_TO = 44;
const SIZES = [16, 24, 30, 32, 44, 48, 64, 128, 256, 512, 1024];

const RADIOS = /(<path fill="#(?:AAFFEC|5FADFF)" d=")([^"]*)"/g;
const SPARKS = '<path fill="#FFAD55"';
const FRAME = 'viewBox="0 0 1024 1024"';
if ([...master.matchAll(RADIOS)].length !== 2 || !master.includes(SPARKS) || !master.includes(FRAME)) throw new Error("icon.svg no longer has the parts this script simplifies");

const withoutLowerBar = (d) => d.match(/M[^M]*/g).filter((_, i) => i !== 1).join("");
const small = master
  .replace(RADIOS, (_, head, d) => `${head}${withoutLowerBar(d)}"`)
  .replace(SPARKS, `${SPARKS} stroke="#FFAD55" stroke-width="16"`);
const trimmed = (svg) => svg.replace(FRAME, 'viewBox="92 92 840 840"');

const render = (name, svg) => {
  const source = join(work, `${name}.svg`);
  const out = join(work, name);
  mkdirSync(out);
  writeFileSync(source, svg);
  execFileSync("npx", ["tauri", "icon", source, "-o", out, "--png", SIZES.join(",")], { cwd: root, stdio: "pipe" });
  return (size) => readFileSync(join(out, `${size}x${size}.png`));
};

const ico = (images) => {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(([size, png], i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size % 256, at);
    head.writeUInt8(size % 256, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map(([, png]) => png)]);
};

try {
  const full = render("full", master);
  const fine = render("small", small);
  const web = render("web", trimmed(master));
  const pick = (size) => (size <= SMALL_UP_TO ? fine : full)(size);

  const icons = join(root, "src-tauri/icons");
  const standard = join(work, "standard");
  execFileSync("npx", ["tauri", "icon", join(work, "full.svg"), "-o", standard], { cwd: root, stdio: "pipe" });
  for (const name of readdirSync(icons)) copyFileSync(join(standard, name), join(icons, name));
  writeFileSync(join(icons, "32x32.png"), pick(32));
  writeFileSync(join(icons, "Square30x30Logo.png"), pick(30));
  writeFileSync(join(icons, "Square44x44Logo.png"), pick(44));
  writeFileSync(join(icons, "icon.ico"), ico([32, 16, 24, 48, 64, 256].map((size) => [size, pick(size)])));

  const iconset = join(work, "icon.iconset");
  mkdirSync(iconset);
  for (const points of [16, 32, 128, 256, 512]) {
    writeFileSync(join(iconset, `icon_${points}x${points}.png`), pick(points));
    writeFileSync(join(iconset, `icon_${points}x${points}@2x.png`), pick(points * 2));
  }
  execFileSync("iconutil", ["-c", "icns", iconset, "-o", join(icons, "icon.icns")]);

  writeFileSync(join(root, "public/icon.svg"), trimmed(master));
  writeFileSync(join(root, "team/web/public/icon.svg"), trimmed(master));
  writeFileSync(join(root, "team/web/public/tab.svg"), trimmed(small));
  writeFileSync(join(root, "team/web/public/icon.png"), web(512));
} finally {
  rmSync(work, { recursive: true, force: true });
}
