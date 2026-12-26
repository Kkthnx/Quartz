// WCAG 2.2 gate for every color pair the skin uses. Exit code 1 on any miss.
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { contrast, clampAccent } from "./lib/color.mjs";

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

// Windows' subtle fills are white at low alpha, read from roles.css, so they
// are checked as composited over each surface they sit on. Text on the hover
// fill is the light case, pressed is darker and is listed for information.
const SUBTLE_ON = ["bg-base", "bg-layer", "surface-card", "surface-raised"];
const SUBTLE_RULES = [
  ["text-primary", SUBTLE_ON, "nav rows, menu items, selected game row"],
  ["text-secondary", SUBTLE_ON, "game rows, title bar buttons, links"],
  ["text-tertiary", ["bg-base"], "not installed game row"],
  ["accent-text", ["bg-base", "surface-raised"], "updating game row, checked menu item"],
  ["status-ingame", ["bg-base"], "running game row"],
];

function subtleAlphas(rolesPath) {
  const css = readFileSync(rolesPath, "utf8");
  const out = {};
  for (const m of css.matchAll(/--q-fill-subtle-(\w+):\s*rgba\(255,\s*255,\s*255,\s*([\d.]+)\)/g)) out[m[1]] = Number(m[2]);
  if (!out.hover || !out.pressed) throw new Error("subtle fills not found in roles.css");
  return out;
}

function over(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return "#" + [16, 8, 0].map((s) => Math.round(((n >> s) & 255) * (1 - alpha) + 255 * alpha).toString(16).padStart(2, "0")).join("").toUpperCase();
}

// System accents plus the dark and black shades Millennium can hand over.
export const ACCENTS = ["#0078D4", "#FFB900", "#E81123", "#0063B1", "#744DA9", "#00B7C3", "#107C10", "#C30052", "#000000", "#001A68", "#5A0000", "#FFFFFF"];
// The default Play green plus picks that stress the lightness floor.
export const PLAYS = ["#6CCB5F", "#FF8C00", "#2E7D32", "#B00020", "#000000", "#FFFFFF"];
const PLAY_FLOOR = 0.7;
const ACCENT_BGS = ["bg-base", "bg-layer", "surface-card"];

// Same fades the CSS applies to --q-accent-fill and --q-play-face.
function fade(hex, base, part) {
  const rgb = (h) => [16, 8, 0].map((s) => (parseInt(h.slice(1), 16) >> s) & 255);
  const under = rgb(base);
  return "#" + rgb(hex).map((v, i) => Math.round(v * part + under[i] * (1 - part)).toString(16).padStart(2, "0")).join("").toUpperCase();
}

function check(failures, fg, bg, fgHex, bgHex, need, why) {
  const r = contrast(fgHex, bgHex);
  const tag = need === null ? "info" : r >= need ? "pass" : "FAIL";
  if (tag === "FAIL") failures.n++;
  console.log(`${tag.padEnd(4)} ${r.toFixed(2).padStart(5)}  ${fg.padEnd(15)} on ${bg.padEnd(19)} (${why})`);
}

export function main(palettePath, rolesPath) {
  const subtle = subtleAlphas(rolesPath);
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
    console.log(`
-- ${pal.label}, subtle fills composited (hover ${subtle.hover}, pressed ${subtle.pressed}) --`);
    for (const bg of SUBTLE_ON) {
      console.log(`info  ${bg.padEnd(15)} ${colors[bg]}  hover ${over(colors[bg], subtle.hover)}  pressed ${over(colors[bg], subtle.pressed)}`);
    }
    for (const [fg, bgs, why] of SUBTLE_RULES) {
      for (const bg of bgs) check(failures, fg, `hover on ${bg}`, colors[fg], over(colors[bg], subtle.hover), TEXT, why);
    }
    console.log(`\n-- ${pal.label}, custom accents after the lightness floor --`);
    for (const accent of ACCENTS) {
      const fill = clampAccent(accent);
      const label = `${accent}>${fill}`;
      for (const bg of ACCENT_BGS) check(failures, label, bg, fill, colors[bg], UI, "accent fill edge");
      for (const [name, hex] of [["fill", fill], ["hover", fade(fill, colors["bg-base"], 0.9)], ["pressed", fade(fill, colors["bg-base"], 0.8)]]) {
        check(failures, "on-accent", `${accent} ${name}`, colors["on-accent"], hex, TEXT, "primary button label");
      }
    }
    console.log(`\n-- ${pal.label}, custom Play colors after the lightness floor --`);
    for (const play of PLAYS) {
      const face = clampAccent(play, PLAY_FLOOR);
      const label = `${play}>${face}`;
      for (const bg of ACCENT_BGS) check(failures, label, bg, face, colors[bg], UI, "Play fill edge");
      for (const [name, hex] of [["face", face], ["hover", fade(face, colors["bg-base"], 0.9)], ["pressed", fade(face, colors["bg-base"], 0.88)]]) {
        check(failures, "on-play", `${play} ${name}`, colors["on-play"], hex, TEXT, "Play button label");
      }
    }
  }
  console.log(`\n${failures.n} failing pairs`);
  return failures.n ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url));
  process.exit(main(join(here, "palettes.json"), join(here, "..", "src", "tokens", "roles.css")));
}
