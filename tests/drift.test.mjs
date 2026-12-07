import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { collectBareClasses, checkDrift } from "../tools/lib/drift.mjs";

function tree(files) {
  const dir = mkdtempSync(join(tmpdir(), "quartz-drift-"));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}

const src = {
  "a.css": [
    "/* .InComment { } */",
    '[q="Anchor.Key"] .Kept:not(.AlsoKept) { opacity: 0.5; transition: color 0.1s; }',
    ".MillenniumWindow_Settings .MillenniumSettings .q-own .QuartzNavItem .Gone {",
    "  color: red;",
    "}",
    "@media (forced-colors: active) {",
    "  .InMedia { color: red; }",
    "}",
    "html.some-plugin .Kept { }",
  ].join("\n"),
};

test("collects bare selector classes and skips comments, own names and plugin classes", () => {
  const found = collectBareClasses(tree(src));
  assert.deepEqual([...found.keys()].sort(), ["AlsoKept", "Gone", "InMedia", "Kept"]);
  assert.deepEqual(found.get("Gone"), ["a.css:3"]);
  assert.deepEqual(found.get("InMedia"), ["a.css:7"]);
});

test("names found in a Steam script or stylesheet pass, a rename is listed", () => {
  const steam = tree({
    "x.js": 'e.exports={a:"Kept",b:"AlsoKept"}',
    "css/y.css": ".InMedia { color: red }",
  });
  const errors = checkDrift(tree(src), steam);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^\.Gone not found/);
  assert.match(errors[0], /a\.css:3/);
});

test("every missing name is listed", () => {
  const steam = tree({ "x.js": 'var a="Kept"' });
  const errors = checkDrift(tree(src), steam);
  assert.deepEqual(errors.map((e) => e.split(" ")[0]).sort(), [".AlsoKept", ".Gone", ".InMedia"]);
});

test("a MillenniumDesktopSidebar suffix name is exempt, another Millennium name is not", () => {
  const own = tree({
    "b.css": [
      ".MillenniumDesktopSidebar_Title { color: red; }",
      ".MillenniumSettings .MillenniumDesktopSidebar_Anything { color: red; }",
      ".MillenniumFoo { color: red; }",
    ].join("\n"),
  });
  assert.deepEqual([...collectBareClasses(own).keys()], ["MillenniumFoo"]);
});
