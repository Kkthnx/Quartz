import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

function walk(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(js|css)$/i.test(name)) out.push(p);
  }
  return out;
}

// The scripts and stylesheets of the installed client. Steam leaves files of
// older clients in the same folder, so its own install list decides which ones
// count. Without a list, as in the tests, every file does.
export function steamFiles(steamuiDir) {
  const list = join(steamuiDir, "..", "package", "steam_client_win64.installed");
  if (!existsSync(list)) return walk(steamuiDir);
  const files = [];
  for (const line of readFileSync(list, "utf8").split(/\r?\n/)) {
    const m = /^steamui[\\/]([^,]+\.(?:js|css)),/i.exec(line);
    if (!m) continue;
    const p = join(steamuiDir, m[1]);
    if (existsSync(p)) files.push(p);
  }
  return files.length ? files : walk(steamuiDir);
}

export function steamChangelist(steamuiDir) {
  const p = join(steamuiDir, "changelist.txt");
  return existsSync(p) ? readFileSync(p, "utf8").split(/\r?\n/)[0].trim() || null : null;
}
