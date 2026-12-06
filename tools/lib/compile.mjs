import { readFileSync } from "node:fs";
import { dirname, resolve, relative } from "node:path";
import { resolveRef } from "./classmap.mjs";

// Only a whole-line import is inlined, so a stray @import in a comment or
// string is never mistaken for one.
const IMPORT = /^\s*@import\s+"([^"]+)"\s*;\s*$/;
// The skin writes selectors by stable key, e.g. [q="Anchor.Key"].
const REF = /\[q="([^"]*)"\]/g;
// Icons are written as svg("name") and come from <iconDir>/<name>.svg.
const SVG_REF = /\bsvg\(\s*"([^"]*)"\s*\)/g;
export const ICON_LIMIT = 2048;
// An icon is a picture only. Anything that runs, loads or styles from outside
// is refused, so a data url can never fetch or execute.
const UNSAFE = [/<script/i, /<image/i, /<foreignObject/i, /<style/i, /\shref\s*=\s*["'](?!#)/i, /\son[a-z]+\s*=/i];

// Returns { text, bytes } or { error }. text is the whole url("...") token as
// it lands in the CSS, and the cap applies to its length.
export function encodeIcon(file) {
  let raw;
  try {
    raw = readFileSync(file, "utf8");
  } catch (e) {
    return { error: e.code === "ENOENT" ? "missing" : `cannot read (${e.code ?? e.message})` };
  }
  if (UNSAFE.some((re) => re.test(raw))) return { error: "unsafe svg" };
  const payload = raw
    .replace(/<\?xml[\s\S]*?\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/>\s+</g, "><")
    .trim()
    .replaceAll('"', "'")
    .replace(/[%#<>]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/\s+/g, " ");
  const text = `url("data:image/svg+xml,${payload}")`;
  const bytes = Buffer.byteLength(text);
  if (bytes > ICON_LIMIT) return { error: `is ${bytes} bytes encoded, over ${ICON_LIMIT} bytes` };
  return { text, bytes };
}

// Pure: reads sources, returns the result. The caller decides what to write.
export function compile(entryPath, maps, opts = {}) {
  const iconDir = opts.iconDir ?? resolve(dirname(entryPath), "../icons");
  const icons = new Map();
  const errors = [];
  const done = new Set();
  const parts = [];
  const shown = (p) => relative(process.cwd(), p).replaceAll("\\", "/");

  function visit(file, stack) {
    if (stack.includes(file)) {
      errors.push(`${shown(file)}: import cycle (${[...stack, file].map(shown).join(" -> ")})`);
      return;
    }
    if (done.has(file)) return;
    done.add(file);
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch (e) {
      errors.push(`${shown(file)}: cannot read (${e.code ?? e.message})`);
      return;
    }
    const lines = text.split(/\r?\n/);
    const out = [];
    lines.forEach((line, i) => {
      const imp = IMPORT.exec(line);
      if (imp) {
        // Flush what came before so inlined output keeps source order.
        if (out.length) parts.push(out.splice(0).join("\n"));
        visit(resolve(dirname(file), imp[1]), [...stack, file]);
        return;
      }
      out.push(
        line
          .replace(REF, (_, ref) => {
            const r = resolveRef(maps, ref);
            if (r.error) {
              errors.push(`${shown(file)}:${i + 1}: ${r.error}`);
              return `[q="${ref}"]`;
            }
            return "." + r.hash;
          })
          .replace(SVG_REF, (whole, name) => {
            const at = `${shown(file)}:${i + 1}: `;
            // A plain name keeps the lookup inside the icon folder.
            const r = /^[a-z0-9-]+$/.test(name) ? encodeIcon(resolve(iconDir, name + ".svg")) : { error: "missing" };
            if (r.error) {
              errors.push(r.error === "missing" ? `${at}unknown icon "${name}"` : `${at}icon "${name}" ${r.error}`);
              return whole;
            }
            icons.set(name, r.bytes);
            return r.text;
          }),
      );
    });
    if (out.length) parts.push(out.join("\n"));
  }

  visit(resolve(entryPath), []);
  // Comments explain the sources and are not shipped, so the output stays
  // small and blank runs left behind are collapsed. The guards below read the
  // stripped text, so a ref or import written in a comment never trips them.
  const css = parts
    .join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n");
  // A leftover ref or import in any quoting form means the compiler did not
  // understand it, so it must not ship as dead CSS.
  const live = css;
  const entry = shown(resolve(entryPath));
  // Refs already reported above stay in the output, so skip them here.
  const leftovers = errors.length ? [] : live.split("\n");
  leftovers.forEach((line, i) => {
    // The compiler's own icon urls are the only url() allowed to ship.
    if (/url\(/i.test(line.replace(/url\("data:image\/svg\+xml,[^"]*"\)/g, ""))) {
      errors.push(`${entry}: output line ${i + 1} has a url() other than an inlined icon, write svg("name") for an icon`);
    }
    if (/\[\s*q\s*[~|^$*]?=/.test(line)) {
      errors.push(`${entry}: output line ${i + 1} still has a [q= selector, write it as [q="Anchor.Key"]`);
    }
    if (/@import/i.test(line)) {
      errors.push(`${entry}: output line ${i + 1} still has an @import, write it as @import "file.css"; on its own line`);
    }
  });
  const importantCount = (live.match(/!important/g) ?? []).length;
  return { css, errors, importantCount, icons };
}
