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
// An icon is a picture only. Only plain drawing elements and attributes are
// accepted, so a data url can never run, fetch or restyle anything. A list of
// what is allowed holds up better than a list of what is not.
const ELEMENTS = new Set(
  ["svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "defs",
    "linearGradient", "radialGradient", "stop", "clipPath", "mask", "use"].map((n) => n.toLowerCase()),
);
const ATTRIBUTES = new Set([
  "id", "xmlns", "xmlns:xlink", "viewBox", "preserveAspectRatio", "width", "height",
  "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "fx", "fy", "fr", "d", "points", "transform",
  "fill", "fill-opacity", "fill-rule", "clip-rule", "clip-path", "mask", "opacity",
  "stroke", "stroke-width", "stroke-opacity", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit",
  "stroke-dasharray", "stroke-dashoffset", "stop-color", "stop-opacity", "offset",
  "gradientUnits", "gradientTransform", "spreadMethod", "clipPathUnits", "maskUnits", "maskContentUnits",
  "href", "xlink:href",
]);
const NAMESPACES = { xmlns: "http://www.w3.org/2000/svg", "xmlns:xlink": "http://www.w3.org/1999/xlink" };
const TAG = /<(\/?)([^\s/>]+)([^>]*)>/g;
const ATTR = /\s+([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;

// Takes the icon with its xml declaration and comments already removed.
function safeSvg(text) {
  // DOCTYPE, ENTITY, CDATA, processing instructions, entity references and
  // backslashes have no place in a plain icon. A backslash would also start a
  // CSS escape inside the url string.
  if (/<[!?]|&|\\/.test(text)) return false;
  let at = 0;
  for (const m of text.matchAll(TAG)) {
    // Text between tags would be content, and icons have none.
    if (text.slice(at, m.index).trim()) return false;
    at = m.index + m[0].length;
    const [, close, name, rest] = m;
    if (!/^[A-Za-z]+$/.test(name) || !ELEMENTS.has(name.toLowerCase())) return false;
    if (close) {
      if (rest.trim()) return false;
      continue;
    }
    ATTR.lastIndex = 0;
    let used = 0;
    let a;
    while ((a = ATTR.exec(rest))) {
      used = ATTR.lastIndex;
      const key = a[1];
      const value = a[2] ?? a[3];
      if (!ATTRIBUTES.has(key)) return false;
      // Quotes inside a value would break once double quotes become single.
      if (/["']/.test(value)) return false;
      if (key in NAMESPACES && value !== NAMESPACES[key]) return false;
      if (key.endsWith("href") && !value.startsWith("#")) return false;
      if (/url\(/i.test(value.replace(/url\(#[A-Za-z_][\w.-]*\)/g, ""))) return false;
    }
    if (!/^\s*\/?\s*$/.test(rest.slice(used))) return false;
  }
  return !text.slice(at).trim();
}

// Returns { text, bytes } or { error }. text is the whole url("...") token as
// it lands in the CSS, and the cap applies to its length.
export function encodeIcon(file) {
  let raw;
  try {
    raw = readFileSync(file, "utf8");
  } catch (e) {
    return { error: e.code === "ENOENT" ? "missing" : `cannot read (${e.code ?? e.message})` };
  }
  // Only a leading xml declaration is dropped. One anywhere else is refused.
  const clean = raw
    .replace(/^﻿?\s*<\?xml\s[^?]*\?>/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
  if (!safeSvg(clean)) return { error: "unsafe svg" };
  const payload = clean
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
  const lookup = opts.resolve ?? ((ref) => resolveRef(maps, ref));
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
            const r = lookup(ref);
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
    const outside = line.replace(/url\("data:image\/svg\+xml,[^"]*"\)/g, "");
    if (/url\(/i.test(outside)) {
      errors.push(`${entry}: output line ${i + 1} has a url() other than an inlined icon, write svg("name") for an icon`);
    }
    // Any other quoting would ship as an invalid declaration and no icon.
    if (/\bsvg\s*\(/i.test(outside)) {
      errors.push(`${entry}: output line ${i + 1} still has an svg() reference, write it as svg("name")`);
    }
    if (/\[\s*q\s*[~|^$*]?=/.test(line)) {
      errors.push(`${entry}: output line ${i + 1} still has a [q= selector, write it as [q="Anchor.Key"]`);
    }
    if (/@import/i.test(line)) {
      errors.push(`${entry}: output line ${i + 1} still has an @import, write it as @import "file.css"; on its own line`);
    }
  });
  const importantCount = (live.match(/!important/g) ?? []).length;
  return { css, errors, importantCount };
}
