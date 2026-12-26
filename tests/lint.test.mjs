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

test("flags a transition time other than the motion tokens", () => {
  const dir = fixture({
    "surfaces/s.css": [
      "a { transition: color 100ms ease-out; }",
      "b { transition-duration: 83ms; }",
      "c { animation: spin 0.2s linear; }",
      "d { transition: color var(--q-motion-fade); }",
      "/* Steam used 100ms here. */",
    ].join("\n"),
    "options/o.css": "e { transition: opacity 167ms; }\n",
    "tokens/roles.css": ":root { --q-motion-fade: 83ms linear; }\n",
  });
  try {
    assert.deepEqual(lintTree(dir), [
      "options/o.css:1: use --q-motion-fade or --q-motion-move",
      "surfaces/s.css:1: use --q-motion-fade or --q-motion-move",
      "surfaces/s.css:2: use --q-motion-fade or --q-motion-move",
      "surfaces/s.css:3: use --q-motion-fade or --q-motion-move",
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("flags a font size off the ramp", () => {
  const dir = fixture({
    "base/t.css": [
      "a { font-size: 13px; }",
      "b { font-size: 15px; }",
      "c { font-size:22px; }",
      "d { font: 600 16px/20px var(--q-font-text); }",
      "e { font-size: 12px; } f { font-size: 14px; } g { font-size: 18px; }",
      "h { font-size: 20px; } i { font-size: 28px; } j { font-size: 40px; }",
      "k { font-size: 0; } l { font-size: 0px; } m { font-size: inherit; }",
      "n { font: 400 14px/20px var(--q-font-text); }",
      "/* Steam sets 13px here. */",
    ].join("\n"),
  });
  try {
    assert.deepEqual(lintTree(dir), [
      "base/t.css:1: font size off the ramp, use 12, 14, 18, 20, 28 or 40px",
      "base/t.css:2: font size off the ramp, use 12, 14, 18, 20, 28 or 40px",
      "base/t.css:3: font size off the ramp, use 12, 14, 18, 20, 28 or 40px",
      "base/t.css:4: font size off the ramp, use 12, 14, 18, 20, 28 or 40px",
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("flags font weights other than 400 and 600", () => {
  const dir = fixture({
    "surfaces/w.css": [
      "a { font-weight: 700; }",
      "b { font-weight: 300; }",
      "c { font-weight: bold; }",
      "d { font-weight: bolder; }",
      "e { font-weight: lighter; }",
      "f { font: bold 14px/20px var(--q-font-text); }",
      "g { font: 500 14px/20px var(--q-font-text); }",
      "h { font-weight: 400; } i { font-weight: 600; } j { font-weight: normal; }",
      "k { font: 400 14px/20px var(--q-font-text); }",
      "/* Steam sets a bold, lighter 700 label here. */",
      "l { color: var(--q-text-primary); } /* a lighter step */",
    ].join("\n"),
  });
  try {
    const msg = "font weight other than 400 or 600";
    assert.deepEqual(
      lintTree(dir),
      [1, 2, 3, 4, 5, 6, 7].map((n) => `surfaces/w.css:${n}: ${msg}`),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a rule spread over a multi-line comment is not flagged", () => {
  const dir = fixture({
    "surfaces/c.css": ["/* Steam sets", "   font-size: 13px and font-weight: 700", "   with a 100ms fade. */", "a { font-size: 13px; }"].join("\n"),
  });
  try {
    assert.deepEqual(lintTree(dir), ["surfaces/c.css:4: font size off the ramp, use 12, 14, 18, 20, 28 or 40px"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the real src tree is clean", () => {
  assert.deepEqual(lintTree(srcRoot), []);
});
