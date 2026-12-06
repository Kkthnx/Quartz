import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { extractClassMaps, resolveRef } from "../tools/lib/classmap.mjs";

const fixtures = fileURLToPath(new URL("./fixtures/steamui", import.meta.url));
const realDir = "C:/Program Files (x86)/Steam/steamui";

test("extracts hashed entries, drops plain values and merges duplicates", () => {
  const { maps, changelist } = extractClassMaps(fixtures);
  assert.equal(maps.length, 3);
  assert.equal(changelist, null);
  assert.ok(maps.every((m) => !("duration" in m)));
});

test("resolves a unique key", () => {
  const { maps } = extractClassMaps(fixtures);
  assert.equal(resolveRef(maps, "AppDetailsRoot").hash, "_3fp5y6tdU77MdrCQZt_aS9");
});

test("reports an ambiguous key", () => {
  const { maps } = extractClassMaps(fixtures);
  const r = resolveRef(maps, "Container");
  assert.match(r.error, /ambiguous/);
  assert.match(r.error, /Container/);
  assert.match(r.error, /use Anchor\.Key/);
});

test("resolves through an anchor", () => {
  const { maps } = extractClassMaps(fixtures);
  assert.equal(resolveRef(maps, "Throbber.Container").hash, "_2mu1wGa9DBwSPaacW6GVmk");
  assert.equal(resolveRef(maps, "MenuPopup.MenuItem").hash, "_2jXHP0742MyApMUVUM8IFn");
});

test("reports missing keys and anchors", () => {
  const { maps } = extractClassMaps(fixtures);
  assert.match(resolveRef(maps, "Gone").error, /not found/);
  assert.match(resolveRef(maps, "Nope.Container").error, /not found/);
  assert.match(resolveRef(maps, "MenuPopup.Gone").error, /key missing/);
});

test("anchor with differing values is ambiguous", () => {
  const maps = [
    { A: "_aaaaaaaaaaaaaaaaaaaaB1", X: "_xxxxxxxxxxxxxxxxxxxxX1" },
    { A: "_aaaaaaaaaaaaaaaaaaaaB2", X: "_xxxxxxxxxxxxxxxxxxxxX2" },
  ];
  assert.match(resolveRef(maps, "A.X").error, /ambiguous/);
});

test("same anchor value, only some maps have the key", () => {
  const maps = [
    { A: "_aaaaaaaaaaaaaaaaaaaaB1", X: "_xxxxxxxxxxxxxxxxxxxxX1" },
    { A: "_aaaaaaaaaaaaaaaaaaaaB1", Y: "_yyyyyyyyyyyyyyyyyyyyY1" },
  ];
  assert.equal(resolveRef(maps, "A.X").hash, "_xxxxxxxxxxxxxxxxxxxxX1");
  const clash = [...maps, { A: "_aaaaaaaaaaaaaaaaaaaaB1", X: "_xxxxxxxxxxxxxxxxxxxxX2" }];
  assert.match(resolveRef(clash, "A.X").error, /ambiguous/);
});

test("real Steam client", { skip: !existsSync(realDir) && "Steam not installed" }, () => {
  const { maps, changelist } = extractClassMaps(realDir);
  assert.ok(maps.length > 500, `maps: ${maps.length}`);
  const r = resolveRef(maps, "MenuPopup.MenuItem");
  assert.match(r.hash, /^[A-Za-z0-9_-]{20,24}$/);
  assert.ok(changelist === null || typeof changelist === "string");
});
