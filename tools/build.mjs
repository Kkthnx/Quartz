import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { extractClassMaps } from "./lib/classmap.mjs";
import { compile } from "./lib/compile.mjs";
import { checkDrift } from "./lib/drift.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAIN_LIMIT = 102400;
const steamui = process.env.STEAMUI || "C:/Program Files (x86)/Steam/steamui";

if (!existsSync(steamui)) {
  console.error(`steamui folder not found: ${steamui} (set STEAMUI to override)`);
  process.exit(1);
}

const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const { maps, changelist } = extractClassMaps(steamui);
const header = `/* Quartz ${version}, built for Steam changelist ${changelist ?? "unknown"}. Do not edit, built from src/. */\n`;

const jobs = ["main", "menu", "popup"].map((n) => ({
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

// Plain .Class selectors skip the class map, so check them against the client.
for (const e of checkDrift(join(root, "src"), steamui)) {
  failed = true;
  console.error(e);
}

// Compile everything first so a failure in one entry never leaves a half
// updated set of outputs on disk.
const built = [];
for (const job of jobs) {
  const r = compile(job.src, maps);
  if (r.errors.length) {
    failed = true;
    for (const e of r.errors) console.error(e);
    continue;
  }
  const text = header + r.css.replace(/\s*$/, "\n");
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
