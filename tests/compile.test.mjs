import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { extractClassMaps } from "../tools/lib/classmap.mjs";
import { compile, encodeIcon } from "../tools/lib/compile.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const { maps } = extractClassMaps(join(here, "fixtures", "steamui"));

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), "quartz-"));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

test("resolves refs inside an imported partial", () => {
  const dir = project({
    "entry.css": '@import "part.css";\n',
    "part.css": '[q="AppDetailsRoot"] { color: red }\n',
  });
  const r = compile(join(dir, "entry.css"), maps);
  assert.deepEqual(r.errors, []);
  assert.ok(r.css.includes("._3fp5y6tdU77MdrCQZt_aS9 {"));
});

test("reports an unresolvable ref with file and line", () => {
  const dir = project({
    "entry.css": '@import "part.css";\n',
    "part.css": 'a {}\n\n[q="Gone"] { color: red }\n',
  });
  const r = compile(join(dir, "entry.css"), maps);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /part\.css:3/);
  assert.match(r.errors[0], /not found/);
});

test("reports an import cycle", () => {
  const dir = project({
    "a.css": '@import "b.css";\n',
    "b.css": '@import "a.css";\n',
  });
  const r = compile(join(dir, "a.css"), maps);
  assert.ok(r.errors.some((e) => e.includes("cycle")));
});

test("a file imported twice appears once", () => {
  const dir = project({
    "entry.css": '@import "p.css";\n@import "p.css";\n',
    "p.css": ".once { color: red }\n",
  });
  const r = compile(join(dir, "entry.css"), maps);
  assert.equal(r.css.split(".once").length - 1, 1);
});

test("counts !important", () => {
  const dir = project({
    "entry.css": "a { color: red !important; top: 0 !important }\n",
  });
  assert.equal(compile(join(dir, "entry.css"), maps).importantCount, 2);
});

test("fails when a [q= selector survives in any quoting form", () => {
  for (const sel of ["[q='AppDetailsRoot']", "[q=AppDetailsRoot]", '[q="Gone', "[ q = 'X' ]"]) {
    const dir = project({ "entry.css": `${sel} { color: red }\n` });
    const r = compile(join(dir, "entry.css"), maps);
    assert.ok(r.errors.some((e) => e.includes("[q=")), sel);
  }
});

test("fails when an @import survives, single quoted or inline", () => {
  for (const imp of ["@import 'p.css';", '@import url("p.css");', '@import "p.css"; a {}']) {
    const dir = project({ "entry.css": `${imp}\n`, "p.css": "b {}\n" });
    const r = compile(join(dir, "entry.css"), maps);
    assert.ok(r.errors.some((e) => e.includes("@import")), imp);
  }
});

test("ignores [q= and @import written inside comments, and !important in comments", () => {
  const dir = project({
    "entry.css": "/* [q='x'] @import 'y'; !important */\na { color: red !important }\n",
  });
  const r = compile(join(dir, "entry.css"), maps);
  assert.deepEqual(r.errors, []);
  assert.equal(r.importantCount, 1);
});

test("strips comments from the output and keeps the rules", () => {
  const dir = project({
    "entry.css": '/* one\n   two */\n@import "part.css";\na { color: red } /* tail */\n',
    "part.css": '/* note */\nb { color: blue }\n',
  });
  const r = compile(join(dir, "entry.css"), maps);
  assert.deepEqual(r.errors, []);
  assert.ok(!r.css.includes("/*") && !r.css.includes("*/"));
  assert.match(r.css, /b \{ color: blue \}/);
  assert.match(r.css, /a \{ color: red \}/);
  assert.ok(!/\n{3,}/.test(r.css));
});

test("a [q= or @import in a comment is dropped, one outside still fails", () => {
  const dir = project({
    "entry.css": "/* [q='x'] */\n[q='y'] { color: red }\n",
  });
  const r = compile(join(dir, "entry.css"), maps);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /still has a \[q= selector/);
});

const RED = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path fill="#FF0000" d="M0 0h16v16H0z"/></svg>';

test("inlines an svg() reference as a data url", () => {
  const dir = project({
    "icons/a.svg": RED,
    "entries/e.css": '.x { background-image: svg("a"); }\n',
  });
  const r = compile(join(dir, "entries", "e.css"), maps);
  assert.deepEqual(r.errors, []);
  assert.ok(r.css.includes('url("data:image/svg+xml,'));
  assert.ok(r.css.includes("%23FF0000"));
  const payload = /url\("data:image\/svg\+xml,([^"]*)"\)/.exec(r.css)[1];
  assert.ok(r.css.includes(`url("data:image/svg+xml,${payload}");`), "no double quote inside the payload");
  assert.ok(!/[<>\n\r]/.test(payload));
});

test("reports an unknown icon", () => {
  const dir = project({ "icons/a.svg": RED, "entries/e.css": '.x { background-image: svg("nope"); }\n' });
  const r = compile(join(dir, "entries", "e.css"), maps);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /(^|\/)entries\/e\.css:1: unknown icon "nope"$/);
});

test("rejects unsafe svg", () => {
  const bad = [
    '<svg xmlns="http://www.w3.org/2000/svg"><script>x()</script></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><image href="#a"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><style>path{}</style></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><use href="http://x.test/a.svg#b"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" onload="x()"><path d="M0 0h1v1z"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" ONLOAD="x()"/>',
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="http://x.test/a.svg#b"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:s="http://www.w3.org/2000/svg"><s:script>x()</s:script></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><path fill="url(http://x.test/g.svg#a)" d="M0 0h1v1z"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><path style="fill:url(http://x.test/g.svg#a)" d="M0 0h1v1z"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><use href="#a"><set attributeName="href" to="http://x.test/a.svg#b"/></use></svg>',
    '<!DOCTYPE svg [<!ENTITY e "&#60;script>x()&#60;/script>">]><svg xmlns="http://www.w3.org/2000/svg">&e;</svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><?xml-stylesheet href="http://x.test/a.css"?></svg>',
    `<svg xmlns="http://www.w3.org/2000/svg"><path id="it's" d="M0 0h1v1z"/></svg>`,
    String.raw`<svg xmlns="http://www.w3.org/2000/svg"><path id="a\b" d="M0 0h1v1z"/></svg>`,
    '<svg xmlns="http://example.test/ns"/>',
  ];
  for (const svg of bad) {
    const dir = project({ "icons/a.svg": svg, "entries/e.css": '.x { background-image: svg("a"); }\n' });
    const r = compile(join(dir, "entries", "e.css"), maps);
    assert.ok(r.errors.some((e) => e.includes("unsafe svg")), svg);
  }
});

test("rejects an icon over 2048 encoded bytes", () => {
  const big = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M0 0${"h1".repeat(1200)}z"/></svg>`;
  const dir = project({ "icons/a.svg": big, "entries/e.css": '.x { background-image: svg("a"); }\n' });
  const r = compile(join(dir, "entries", "e.css"), maps);
  assert.ok(r.errors.some((e) => e.includes("over 2048 bytes")));
});

test("fails a raw url() in the output", () => {
  const dir = project({ "entries/e.css": ".x { background: url(a.png); }\n" });
  const r = compile(join(dir, "entries", "e.css"), maps);
  assert.ok(r.errors.some((e) => e.includes("url() other than an inlined icon")));
});

test("each shipped icon passes the icon checks", () => {
  for (const name of ["store", "library", "community", "profile", "console"]) {
    const r = encodeIcon(join(here, "..", "src", "icons", `${name}.svg`));
    assert.equal(r.error, undefined, name);
    assert.ok(r.bytes <= 2048, name);
  }
});

test("fails an svg() written with single quotes or no quotes", () => {
  for (const ref of ["svg('a')", "svg(a)"]) {
    const dir = project({ "icons/a.svg": RED, "entries/e.css": `.x { background-image: ${ref}; }\n` });
    const r = compile(join(dir, "entries", "e.css"), maps);
    assert.ok(r.errors.some((e) => e.includes('write it as svg("name")')), ref);
  }
});

test("drops the xml declaration and comments and encodes percent signs", () => {
  const svg = [
    '<?xml version="1.0"?>',
    "<!-- note -->",
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">',
    '  <path opacity="50%" d="M0 0h16v16H0z"/>',
    "</svg>",
    "",
  ].join("\n");
  const dir = project({ "icons/a.svg": svg, "entries/e.css": '.x { background-image: svg("a"); }\n' });
  const r = compile(join(dir, "entries", "e.css"), maps);
  assert.deepEqual(r.errors, []);
  const payload = /url\("data:image\/svg\+xml,([^"]*)"\)/.exec(r.css)[1];
  assert.ok(payload.startsWith("%3Csvg "));
  assert.ok(payload.includes("50%25"));
  assert.ok(!payload.includes("note") && !payload.includes("?xml"));
});
