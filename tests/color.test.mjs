import { test } from "node:test";
import assert from "node:assert/strict";
import { hexToRgb, contrast, toOklch, fromOklch, clampAccent } from "../tools/lib/color.mjs";

const ACCENTS = ["#0078D4", "#FFB900", "#E81123", "#0063B1", "#744DA9", "#00B7C3", "#107C10", "#C30052", "#000000", "#001A68", "#5A0000", "#FFFFFF"];

test("hexToRgb reads six digit hex", () => {
  assert.deepEqual(hexToRgb("#4CC2FF"), [76, 194, 255]);
});

test("white on #202020 is about 16.29 (hand computed 1.05 / 0.0644)", () => {
  assert.ok(Math.abs(contrast("#FFFFFF", "#202020") - 16.29) <= 0.05);
});

test("oklch round trip stays within 1 per channel", () => {
  const back = hexToRgb(fromOklch(toOklch("#4CC2FF")));
  const orig = hexToRgb("#4CC2FF");
  back.forEach((v, i) => assert.ok(Math.abs(v - orig[i]) <= 1, `channel ${i}: ${v} vs ${orig[i]}`));
});

test("fromOklch maps an out of gamut color back into sRGB", () => {
  const hex = fromOklch({ l: 0.75, c: 0.4, h: 150 });
  assert.match(hex, /^#[0-9A-F]{6}$/);
});

for (const accent of ACCENTS) {
  test(`clamped ${accent} takes black text and meets 3:1 on Graphite`, () => {
    const fill = clampAccent(accent);
    assert.ok(contrast("#000000", fill) >= 4.5, `black on ${fill} = ${contrast("#000000", fill)}`);
    assert.ok(contrast(fill, "#202020") >= 3, `${fill} on #202020 = ${contrast(fill, "#202020")}`);
  });
}
