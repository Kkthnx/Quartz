import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// Skin selectors written as [q="Anchor.Key"] go through the class map and fail
// loudly when Steam renames a key. Plain `.Name` selectors bypass it, so this
// checks that each such name still shows up in Steam's own files.
// QuartzNavItem marks the nav items that Quartz's own script adds.
const OWN = [/^MillenniumWindow_/, /^Millennium(Settings|DesktopSidebar(_\w+)?)$/, /^q-/, /^QuartzNavItem$/];
const TOKEN = /[A-Za-z_][\w-]*/g;

function walk(dir, ext, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, ext, out);
    else if (name.endsWith(ext)) out.push(p);
  }
  return out;
}

// Blank out comments and strings but keep newlines so line numbers survive.
function blank(text) {
  const keepBreaks = (m) => m.replace(/[^\r\n]/g, " ");
  return text.replace(/\/\*[\s\S]*?\*\//g, keepBreaks).replace(/"[^"\n]*"|'[^'\n]*'/g, keepBreaks);
}

// Class names that appear in a selector prelude (the text before a `{`).
export function collectBareClasses(srcDir) {
  const found = new Map();
  for (const file of walk(srcDir, ".css")) {
    const text = blank(readFileSync(file, "utf8"));
    const shown = relative(srcDir, file).replaceAll("\\", "/");
    for (const m of text.matchAll(/([^{};]*)\{/g)) {
      const prelude = m[1];
      if (prelude.trimStart().startsWith("@")) continue;
      for (const c of prelude.matchAll(/(html)?\.([A-Za-z_][\w-]*)/g)) {
        // html.<name> is the class a Millennium plugin puts on the root.
        if (c[1]) continue;
        const name = c[2];
        if (OWN.some((re) => re.test(name))) continue;
        const line = text.slice(0, m.index + c.index).split("\n").length;
        if (!found.has(name)) found.set(name, []);
        found.get(name).push(`${shown}:${line}`);
      }
    }
  }
  return found;
}

// Every identifier-like token in Steam's scripts and stylesheets.
export function steamTokens(steamuiDir) {
  const tokens = new Set();
  const files = readdirSync(steamuiDir).filter((n) => n.endsWith(".js")).sort().map((n) => join(steamuiDir, n));
  const cssDir = join(steamuiDir, "css");
  if (existsSync(cssDir)) files.push(...walk(cssDir, ".css"));
  for (const f of files) for (const t of readFileSync(f, "utf8").matchAll(TOKEN)) tokens.add(t[0]);
  return tokens;
}

export function checkDrift(srcDir, steamuiDir) {
  const tokens = steamTokens(steamuiDir);
  const errors = [];
  for (const [name, where] of collectBareClasses(srcDir)) {
    if (!tokens.has(name)) errors.push(`.${name} not found in the Steam client (${where.join(", ")})`);
  }
  return errors;
}
