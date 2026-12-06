import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

// Steam's compiled CSS modules export objects like {Name:"_hash22chars"}.
// The hashes change between client builds, so the skin names classes by their
// stable key and this module looks the current hash up in the local client.
const KEY = String.raw`(?:"[^"\\]+"|[A-Za-z_$][\w$-]*)`;
// A value is a string, or a plain scalar so one non-string entry does not split a map.
const VALUE = String.raw`(?:"[^"\\]*"|[^,{}"\[\]()]*)`;
const ITEM = String.raw`${KEY}\s*:\s*${VALUE}`;
// Single pass per file: a brace followed by a comma separated run of entries.
const RUN = new RegExp(String.raw`\{(${ITEM}(?:\s*,\s*${ITEM})+)`, "g");
const PAIR = new RegExp(String.raw`(${KEY})\s*:\s*"([^"\\]*)"`, "g");
const HASH = /^[A-Za-z0-9_-]{20,24}$/;

function isHash(v) {
  return HASH.test(v) && /[A-Z]/.test(v) && /[a-z]/.test(v);
}

function unquote(k) {
  return k[0] === '"' ? k.slice(1, -1) : k;
}

export function extractClassMaps(dir) {
  const seen = new Set();
  const maps = [];
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith(".js")) continue;
    const src = readFileSync(join(dir, name), "utf8");
    for (const run of src.matchAll(RUN)) {
      const map = {};
      let strings = 0;
      let kept = 0;
      for (const p of run[1].matchAll(PAIR)) {
        strings++;
        if (isHash(p[2])) {
          map[unquote(p[1])] = p[2];
          kept++;
        }
      }
      if (strings < 2 || kept === 0) continue;
      const sig = JSON.stringify(Object.entries(map).sort());
      if (seen.has(sig)) continue;
      seen.add(sig);
      maps.push(map);
    }
  }
  let changelist = null;
  const clPath = join(dir, "changelist.txt");
  if (existsSync(clPath)) {
    changelist = readFileSync(clPath, "utf8").split(/\r?\n/)[0].trim() || null;
  }
  return { maps, changelist };
}

function candidates(maps, key) {
  const withKey = maps.filter((m) => key in m);
  return withKey.map((m) => {
    const unique = Object.keys(m).filter((k) => maps.filter((o) => k in o).length === 1);
    const shown = (unique.length ? unique : Object.keys(m)).slice(0, 3);
    return `[${shown.join(", ")}]`;
  });
}

export function resolveRef(maps, ref) {
  const dot = ref.indexOf(".");
  if (dot === -1) {
    const hits = maps.filter((m) => ref in m);
    if (hits.length === 0) return { error: `${ref}: not found` };
    const values = new Set(hits.map((m) => m[ref]));
    if (values.size === 1) return { hash: hits[0][ref] };
    return {
      error: `${ref}: ambiguous, use Anchor.Key (candidates: ${candidates(hits, ref).join(" ")})`,
    };
  }
  const anchor = ref.slice(0, dot);
  const key = ref.slice(dot + 1);
  const anchored = maps.filter((m) => anchor in m);
  if (anchored.length === 0) return { error: `${ref}: not found (anchor ${anchor})` };
  // Only maps holding both names count. An anchor shared by unrelated modules
  // (two different MenuPopup hashes) is fine as long as the key is unambiguous.
  const hits = anchored.filter((m) => key in m);
  if (hits.length === 0) return { error: `${ref}: anchor found but key missing` };
  if (new Set(hits.map((m) => m[key])).size > 1) {
    return {
      error: `${ref}: ambiguous, anchor maps disagree on ${key} (candidates: ${candidates(hits, key).join(" ")})`,
    };
  }
  return { hash: hits[0][key] };
}
