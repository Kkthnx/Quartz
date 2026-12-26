import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { classResolver, loadClasses } from "./lib/classes.mjs";
import { compile, encodeIcon } from "./lib/compile.mjs";
import { checkDrift, steamTokens } from "./lib/drift.mjs";
import { lintTree } from "./lib/lint.mjs";
import { steamChangelist } from "./lib/steam-files.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAIN_LIMIT = 131072;
const steamui = process.env.STEAMUI || "C:/Program Files (x86)/Steam/steamui";

if (!existsSync(steamui)) {
  console.error(`steamui folder not found: ${steamui} (set STEAMUI to override)`);
  process.exit(1);
}

const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const changelist = steamChangelist(steamui);
const tokens = steamTokens(steamui);
const resolveClass = classResolver(loadClasses(join(root, "tools", "classes.json")), tokens);
const header = `/* Quartz ${version}, built for Steam changelist ${changelist ?? "unknown"}. Do not edit, built from src/. */\n`;

const jobs = ["main", "menu", "popup", "friends", "overlay", "signin", "web"].map((n) => ({
  src: join(root, "src", "entries", `${n}.css`),
  out: join(root, `quartz.${n}.css`),
  name: `quartz.${n}.css`,
}));
const optDir = join(root, "src", "options");
if (existsSync(optDir)) {
  for (const f of readdirSync(optDir).sort()) {
    if (f.endsWith(".css")) {
      jobs.push({ src: join(optDir, f), out: join(root, "options", f), name: `options/${f}` });
    }
  }
}

let failed = false;

// The output guard cannot tell a hand-written data url from an inlined icon,
// so the source rules run here too and not only in the tests.
for (const e of lintTree(join(root, "src"))) {
  failed = true;
  console.error(`src/${e}`);
}

// Plain .Class selectors skip the class map, so check them against the client.
for (const e of checkDrift(join(root, "src"), steamui, tokens)) {
  failed = true;
  console.error(e);
}

// Every icon is checked here, so a bad file fails the build even before a
// rule uses it.
const iconDir = join(root, "src", "icons");
const icons = existsSync(iconDir) ? readdirSync(iconDir).filter((f) => f.endsWith(".svg")).sort() : [];
let iconBytes = 0;
for (const f of icons) {
  const r = encodeIcon(join(iconDir, f));
  if (r.error) {
    failed = true;
    console.error(`src/icons/${f}: ${r.error === "missing" ? "cannot read" : r.error}`);
  } else iconBytes += r.bytes;
}

// Compile everything first so a failure in one entry never leaves a half
// updated set of outputs on disk.
const built = [];
for (const job of jobs) {
  const r = compile(job.src, null, { iconDir, resolve: resolveClass });
  if (r.errors.length) {
    failed = true;
    for (const e of r.errors) console.error(e);
    continue;
  }
  // One declaration per line stays readable. Indents and blank lines only cost load time.
  const text = `${header}${r.css.trim().replace(/\s*\n\s*/g, "\n")}\n`;
  const bytes = Buffer.byteLength(text);
  built.push({ job, text, bytes, important: r.importantCount });
  if (job.name === "quartz.main.css" && bytes > MAIN_LIMIT) {
    console.error(`quartz.main.css is ${bytes} bytes, over the ${MAIN_LIMIT} byte limit`);
    failed = true;
  }
}

if (failed) {
  console.error("build failed, no files written");
  process.exit(1);
}
for (const { job, text, bytes, important } of built) {
  mkdirSync(dirname(job.out), { recursive: true });
  writeFileSync(job.out, text);
  console.log(`${job.name}  ${bytes} bytes  ${important} !important`);
}
for (const f of readdirSync(join(root, "src", "scripts")).sort()) {
  const text = readFileSync(join(root, "src", "scripts", f), "utf8");
  writeFileSync(join(root, `quartz.${f}`), text);
  console.log(`quartz.${f}  ${Buffer.byteLength(text)} bytes`);
}
console.log(`icons  ${icons.length} files  ${iconBytes} bytes encoded`);
