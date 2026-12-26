import { readFileSync } from "node:fs";

// Steam's current bundles drop the readable class names, so tools/classes.json
// records them. Each name holds the long class older clients used, when there
// was one, and the short classes that stand for it now.
export function loadClasses(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

// Returns a resolver for the compiler. tokens holds every name in the client.
// The long class is what ships, because Millennium translates it for the
// running client and keeps doing so after a Steam update. Without one the
// short class ships as it is.
export function classResolver(classes, tokens) {
  return (ref) => {
    const entry = Object.hasOwn(classes, ref) ? classes[ref] : null;
    if (!entry) return { error: `${ref}: not in tools/classes.json` };
    if (!entry.now.some((c) => tokens.has(c))) return { error: `${ref}: gone from the Steam client` };
    return { hash: entry.stable ?? entry.now.find((c) => tokens.has(c)) };
  };
}

function current(table, stable) {
  return [...new Set([...(table.multi?.[stable] ?? []), ...(stable in table.map ? [table.map[stable]] : [])])];
}

// Reads the short classes of every entry again. Returns the names that have
// none in this client, which stay as they were for the build to report.
export function refreshClasses(classes, table, tokens) {
  const lost = [];
  for (const [ref, entry] of Object.entries(classes)) {
    const now = entry.stable ? current(table, entry.stable).filter((c) => tokens.has(c)) : [];
    if (now.length) entry.now = now;
    else if (!entry.now.some((c) => tokens.has(c))) lost.push(ref);
  }
  return lost;
}

// Records a class seen in the client. The long class is kept only when it
// stands for that one class, since a shared one would style other parts too.
export function setClass(classes, table, ref, cls) {
  const stable = Object.keys(table.map).filter((s) => {
    const now = current(table, s);
    return now.length === 1 && now[0] === cls;
  });
  classes[ref] = stable.length ? { stable: stable[0], now: [cls] } : { now: [cls] };
}

export function formatClasses(classes) {
  const lines = Object.keys(classes).sort().map((k) => `${JSON.stringify(k)}: ${JSON.stringify(classes[k])}`);
  return `{\n${lines.join(",\n")}\n}\n`;
}
