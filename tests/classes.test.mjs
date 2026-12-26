import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { classResolver, formatClasses, loadClasses, refreshClasses, setClass } from "../tools/lib/classes.mjs";
import { steamFiles } from "../tools/lib/steam-files.mjs";
import { steamTokens } from "../tools/lib/drift.mjs";

function tree(files) {
  const dir = mkdtempSync(join(tmpdir(), "quartz-classes-"));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}

test("the long class ships when there is one, else the live short class", () => {
  const resolve = classResolver(
    { A: { stable: "_longA", now: ["shortA-"] }, B: { now: ["oldB-", "shortB-"] } },
    new Set(["shortA-", "shortB-"]),
  );
  assert.deepEqual(resolve("A"), { hash: "_longA" });
  assert.deepEqual(resolve("B"), { hash: "shortB-" });
});

test("a class the client dropped and an unknown name are errors", () => {
  const resolve = classResolver({ A: { stable: "_longA", now: ["shortA-"] } }, new Set());
  assert.match(resolve("A").error, /gone from the Steam client/);
  assert.match(resolve("toString").error, /not in tools\/classes\.json/);
});

test("files the install list does not name are left out", () => {
  const root = tree({
    "steamui/live.js": 'a="Live"',
    "steamui/css/live.css": ".-Live-Too {}",
    "steamui/old.js": 'a="Stale"',
    "package/steam_client_win64.installed": "steamui\\live.js,10;1;1\nsteamui\\css\\live.css,10;1;1\nbin\\x.js,1;1;1\n",
  });
  const dir = join(root, "steamui");
  assert.deepEqual(steamFiles(dir).map((f) => basename(f)).sort(), ["live.css", "live.js"]);
  const tokens = steamTokens(dir);
  assert.ok(tokens.has("Live") && tokens.has("-Live-Too"));
  assert.ok(!tokens.has("Stale"));
});

test("every recorded name has a current class", () => {
  const file = fileURLToPath(new URL("../tools/classes.json", import.meta.url));
  for (const [ref, e] of Object.entries(loadClasses(file))) {
    assert.ok(Array.isArray(e.now) && e.now.length, `${ref} has no current class`);
  }
});

const table = { map: { _longA: "newA-", _longB: "b1-", _longC: "c-" }, multi: { _longB: ["b1-", "b2-"] } };

test("a refresh takes the new short class and lists what is gone", () => {
  const classes = { A: { stable: "_longA", now: ["oldA-"] }, C: { stable: "_longC", now: ["oldC-"] }, D: { now: ["d-"] } };
  assert.deepEqual(refreshClasses(classes, table, new Set(["newA-", "d-"])), ["C"]);
  assert.deepEqual(classes.A.now, ["newA-"]);
  assert.deepEqual(classes.C.now, ["oldC-"]);
  assert.deepEqual(classes.D, { now: ["d-"] });
});

test("a recorded class keeps its long name only when that name is its own", () => {
  const classes = {};
  setClass(classes, table, "A", "newA-");
  setClass(classes, table, "B", "b1-");
  setClass(classes, table, "E", "e-");
  assert.deepEqual(classes, { A: { stable: "_longA", now: ["newA-"] }, B: { now: ["b1-"] }, E: { now: ["e-"] } });
  assert.deepEqual(JSON.parse(formatClasses(classes)), classes);
});
