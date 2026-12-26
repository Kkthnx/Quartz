import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

// Raw hex is how the palettes are stored, so only token files may hold it.
const HEX_OK = /^tokens\/(presets\/[^/]+|roles)\.css$/;
const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/i;

// Durations live in the motion tokens, so roles.css is the one file that may
// spell out a time.
const TIME_OK = /^tokens\/roles\.css$/;
const TIME = /(?<![\w.-])(?:\d+ms|\d*\.?\d+s)\b/i;
const TIME_PROP = /\b(?:transition|animation)[\w-]*\s*:([^;}]*)/gi;
const RAMP = new Set(["0", "12", "14", "18", "20", "28", "40"]);
const WEIGHTS = new Set(["400", "600"]);

const RULES = [
  { re: /\[\s*class\s*[*^$]=/i, msg: "attribute class selector, resolve the class by key instead" },
  { re: /backdrop-filter/i, msg: "backdrop-filter is not allowed" },
  { re: /url\(/i, msg: "url() is not allowed" },
  { re: /@font-face/i, msg: "@font-face is not allowed" },
];

// Blanks comments but keeps their line breaks, so prose that quotes Steam's
// values never trips a rule and line numbers still match the file.
function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
}

// The size and weight a declaration sets, from font-size, font-weight and the
// font shorthand.
function fontValues(line) {
  const sizes = [];
  const weights = [];
  for (const [, v] of line.matchAll(/\bfont-size\s*:\s*([^;}]*)/gi)) {
    const m = v.trim().match(/^(\d*\.?\d+)px\b/i);
    if (m) sizes.push(m[1]);
  }
  for (const [, v] of line.matchAll(/\bfont-weight\s*:\s*([^;}]*)/gi)) weights.push(v.trim().toLowerCase());
  for (const [, v] of line.matchAll(/(?<![\w-])font\s*:\s*([^;}]*)/gi)) {
    const m = v.match(/(?:^|\s)(\d*\.?\d+)px\b/i);
    if (m) sizes.push(m[1]);
    for (const w of v.match(/(?:^|\s)(\d{3}|bold|bolder|lighter)(?=\s)/gi) ?? []) weights.push(w.trim().toLowerCase());
  }
  return { sizes, weights };
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".css") ? [join(dir, e.name)] : [],
  );
}

// Returns "relative/path.css:line: message" for every violation under srcRoot.
export function lintTree(srcRoot) {
  const found = [];
  for (const file of walk(srcRoot).sort()) {
    const rel = relative(srcRoot, file).replaceAll("\\", "/");
    const text = readFileSync(file, "utf8");
    const code = stripComments(text).split(/\r?\n/);
    text.split(/\r?\n/).forEach((line, i) => {
      const at = `${rel}:${i + 1}: `;
      if (!HEX_OK.test(rel) && HEX.test(line)) found.push(at + "raw hex color outside the token files");
      for (const r of RULES) if (r.re.test(line)) found.push(at + r.msg);
      const c = code[i];
      if (!TIME_OK.test(rel) && (/\d+ms\b/i.test(c) || [...c.matchAll(TIME_PROP)].some(([, v]) => TIME.test(v))))
        found.push(at + "use --q-motion-fade or --q-motion-move");
      const { sizes, weights } = fontValues(c);
      if (sizes.some((s) => !RAMP.has(String(Number(s))))) found.push(at + "font size off the ramp, use 12, 14, 18, 20, 28 or 40px");
      if (weights.some((w) => /^\d+$/.test(w) ? !WEIGHTS.has(w) : /^(bold|bolder|lighter)$/.test(w)))
        found.push(at + "font weight other than 400 or 600");
    });
  }
  return found;
}
