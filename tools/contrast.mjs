// WCAG 2.2 gate for every color pair the skin uses. Exit code 1 on any miss.
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { contrast, clampAccent, toOklch, fromOklch } from "./lib/color.mjs";

const TEXT = 4.5; // 1.4.3 normal text
const UI = 3.0; // 1.4.11 non-text, control edges, focus, progress
const SURFACES = ["bg-sunken", "bg-base", "bg-layer", "surface-card", "surface-raised", "surface-hover"];

// [foreground, backgrounds, minimum (null is info only), why]
export const RULES = [
  ["text-primary", SURFACES, TEXT, "titles, game names"],
  ["text-secondary", SURFACES, TEXT, "body, labels"],
  ["text-tertiary", SURFACES, TEXT, "timestamps, hours played"],
  ["accent-text", ["bg-base", "bg-layer", "surface-card", "surface-raised"], TEXT, "links, active tab"],
  ["status-online", ["bg-base", "bg-layer", "surface-raised"], TEXT, "friend name, online"],
  ["status-ingame", ["bg-base", "bg-layer", "surface-raised"], TEXT, "friend name, in game"],
  ["status-away", ["bg-base", "bg-layer", "surface-raised"], TEXT, "friend name, away"],
  ["status-offline", ["bg-base", "bg-layer", "surface-raised"], TEXT, "friend name, offline"],
  ["caution", ["surface-card"], TEXT, "warning text"],
  ["critical", ["surface-card"], TEXT, "error text"],
  ["success", ["surface-card"], TEXT, "success text"],
  ["on-accent", ["accent-fill", "accent-fill-hover", "accent-fill-pressed"], TEXT, "primary button label"],
  ["on-play", ["play-fill"], TEXT, "Play button label"],
  ["accent-fill", ["bg-base", "bg-layer", "surface-card"], UI, "toggle on, selected pill"],
  ["play-fill", ["bg-layer"], UI, "Play button edge"],
  ["download", ["bg-layer", "surface-card"], UI, "progress bar"],
  ["download-paused", ["bg-layer", "surface-card"], UI, "paused progress bar"],
  ["stroke-control", ["bg-base", "surface-card"], null, "card edge, decorative (info only)"],
  ["stroke-strong", ["bg-base", "bg-layer", "surface-card"], UI, "input underline, checkbox edge"],
  ["focus-outer", ["bg-base", "bg-layer", "surface-card", "surface-raised"], UI, "keyboard focus ring"],
  ["text-disabled", ["bg-base", "surface-card"], null, "disabled, exempt (info only)"],
];

// System accents plus the dark and black shades Millennium can hand over.
export const ACCENTS = ["#0078D4", "#FFB900", "#E81123", "#0063B1", "#744DA9", "#00B7C3", "#107C10", "#C30052", "#000000", "#001A68", "#5A0000", "#FFFFFF"];
// The default Play green plus picks that stress the lightness floor.
export const PLAYS = ["#6CCB5F", "#FF8C00", "#2E7D32", "#B00020", "#000000", "#FFFFFF"];
const PLAY_FLOOR = 0.7;
const ACCENT_BGS = ["bg-base", "bg-layer", "surface-card"];

// Same lightness steps the CSS applies to --q-accent-fill.
function shade(hex, dl) {
  const { l, c, h } = toOklch(hex);
  return fromOklch({ l: l + dl, c, h });
}

function check(failures, fg, bg, fgHex, bgHex, need, why) {
  const r = contrast(fgHex, bgHex);
  const tag = need === null ? "info" : r >= need ? "pass" : "FAIL";
  if (tag === "FAIL") failures.n++;
  console.log(`${tag.padEnd(4)} ${r.toFixed(2).padStart(5)}  ${fg.padEnd(15)} on ${bg.padEnd(19)} (${why})`);
}

export function main(palettePath) {
  const data = JSON.parse(readFileSync(palettePath, "utf8"));
  const shared = data.shared;
  delete data.shared;
  const failures = { n: 0 };
  for (const pal of Object.values(data)) {
    const colors = { ...shared, ...pal };
    console.log(`\n== ${pal.label} ==`);
    for (const [fg, bgs, need, why] of RULES) {
      for (const bg of bgs) check(failures, fg, bg, colors[fg], colors[bg], need, why);
    }
    console.log(`\n-- ${pal.label}, custom accents after the lightness floor --`);
    for (const accent of ACCENTS) {
      const fill = clampAccent(accent);
      const label = `${accent}>${fill}`;
      for (const bg of ACCENT_BGS) check(failures, label, bg, fill, colors[bg], UI, "accent fill edge");
      for (const [name, hex] of [["fill", fill], ["hover", shade(fill, 0.05)], ["pressed", shade(fill, -0.06)]]) {
        check(failures, "on-accent", `${accent} ${name}`, colors["on-accent"], hex, TEXT, "primary button label");
      }
    }
    console.log(`\n-- ${pal.label}, custom Play colors after the lightness floor --`);
    for (const play of PLAYS) {
      const face = clampAccent(play, PLAY_FLOOR);
      const label = `${play}>${face}`;
      for (const bg of ACCENT_BGS) check(failures, label, bg, face, colors[bg], UI, "Play fill edge");
      for (const [name, hex] of [["face", face], ["hover", shade(face, 0.05)], ["pressed", shade(face, -0.06)]]) {
        check(failures, "on-play", `${play} ${name}`, colors["on-play"], hex, TEXT, "Play button label");
      }
    }
  }
  console.log(`\n${failures.n} failing pairs`);
  return failures.n ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(main(join(dirname(fileURLToPath(import.meta.url)), "palettes.json")));
}
