// Keeps tools/classes.json in step with Steam. It reads one of the class
// tables from Millennium's repository, src/class_maps/<build>.json.
//   node tools/classes.mjs <table.json>                    refresh every entry
//   node tools/classes.mjs <table.json> <Name> <class>     add or change one,
//     where class is what the element carries in the client right now
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { formatClasses, loadClasses, refreshClasses, setClass } from "./lib/classes.mjs";
import { steamTokens } from "./lib/drift.mjs";

const file = join(dirname(fileURLToPath(import.meta.url)), "classes.json");
const steamui = process.env.STEAMUI || "C:/Program Files (x86)/Steam/steamui";
const [tablePath, name, cls] = process.argv.slice(2);
if (!tablePath || (name && !cls)) {
  console.error("usage: node tools/classes.mjs <table.json> [<Name> <class>]");
  process.exit(1);
}
if (!existsSync(steamui)) {
  console.error(`steamui folder not found: ${steamui} (set STEAMUI to override)`);
  process.exit(1);
}

const table = JSON.parse(readFileSync(tablePath, "utf8"));
const tokens = steamTokens(steamui);
const classes = loadClasses(file);
if (name) {
  if (!tokens.has(cls)) {
    console.error(`${cls} is not in the Steam client`);
    process.exit(1);
  }
  setClass(classes, table, name, cls);
} else {
  for (const ref of refreshClasses(classes, table, tokens)) console.error(`${ref}: no current class found, kept as it was`);
}
writeFileSync(file, formatClasses(classes));
