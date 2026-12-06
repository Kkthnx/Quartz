import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

// Raw hex is how the palettes are stored, so only token files may hold it.
const HEX_OK = /^tokens\/(presets\/[^/]+|roles)\.css$/;
const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/i;

const RULES = [
  { re: /\[\s*class\s*[*^$]=/i, msg: "attribute class selector, resolve the class by key instead" },
  { re: /backdrop-filter/i, msg: "backdrop-filter is not allowed" },
  { re: /url\(/i, msg: "url() is not allowed" },
  { re: /@font-face/i, msg: "@font-face is not allowed" },
];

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
    readFileSync(file, "utf8")
      .split(/\r?\n/)
      .forEach((line, i) => {
        const at = `${rel}:${i + 1}: `;
        if (!HEX_OK.test(rel) && HEX.test(line)) found.push(at + "raw hex color outside the token files");
        for (const r of RULES) if (r.re.test(line)) found.push(at + r.msg);
      });
  }
  return found;
}
