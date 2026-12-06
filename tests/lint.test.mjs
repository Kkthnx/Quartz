import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { lintTree } from "../tools/lib/lint.mjs";

const srcRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), "quartz-lint-"));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}

test("a violating fixture reports every rule with file:line", () => {
  const dir = fixture({
    "base/bad.css": [
      "a { color: #fff; }",
      "b { color: #AABBCC; }",
      "c { color: #11223344; }",
      '[class*="x"] { }',
      '[class^="x"] { }',
      '[class$="x"] { }',
      "d { backdrop-filter: blur(4px); }",
      "e { background: url(a.png); }",
      '@font-face { font-family: "X"; }',
      "f { BACKDROP-FILTER: blur(1px); background: URL(a.png); }",
      '[class *= x] { }',
    ].join("\n"),
  });
  try {
    const found = lintTree(dir);
    assert.equal(found.length, 12);
    assert.ok(found.every((f) => /^base\/bad\.css:\d+: /.test(f)));
    assert.match(found[0], /^base\/bad\.css:1: /);
    assert.match(found[8], /^base\/bad\.css:9: /);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a clean fixture passes, svg() is allowed and hex is allowed in token files", () => {
  const dir = fixture({
    "base/ok.css": 'a { color: var(--q-text-primary, red); background-image: svg("store"); }\n',
    "tokens/roles.css": ":root { --q-x: #123456; }\n",
    "tokens/presets/p.css": ":root { --q-y: #ABC; }\n",
  });
  try {
    assert.deepEqual(lintTree(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the real src tree is clean", () => {
  assert.deepEqual(lintTree(srcRoot), []);
});
