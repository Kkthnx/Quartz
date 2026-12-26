import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const skin = JSON.parse(readFileSync(join(root, "skin.json"), "utf8"));

// The windows Quartz is allowed to style. A condition must target the same set
// as the patches, or an option would apply in some windows and not others.
const ALLOWED = ["^Steam$", "Menu$", "Supernav$", ".ModalDialogPopup", ".FullModalOverlay", ".friendsui-container"];
// Steam's own web pages, matched by full address. The look options follow there.
const WEB = skin.Patches.find((p) => p.TargetCss === "quartz.web.css").MatchRegexString;
const ON_WEB = ["Base", "Font"];
// Toasts, the find bar and the overlay. Only the look options matter there.
const OVERLAY = ["^notificationtoasts_", "_Find$", "^SP Overlay:"];
// The sign-in window's title is translated, so its pattern lists every language Steam has.
const SIGN_IN = skin.Patches.find((p) => p.TargetCss === "quartz.signin.css").MatchRegexString;
const asList = (v) => (Array.isArray(v) ? v : [v]);

test("identity fields", () => {
  assert.equal(skin.name, "Quartz");
  assert.equal(skin.author, "Kkthnx");
  assert.equal(skin.version, "0.1.0");
  assert.deepEqual(skin.github, { owner: "Kkthnx", repo_name: "Quartz" });
  assert.equal(skin.RootColors, "colors.css");
});

test("no default patches, and only the two known scripts", () => {
  assert.equal(skin.UseDefaultPatches, undefined);
  for (const patch of skin.Patches) assert.equal(patch.TargetJs, undefined);
  const scripts = [];
  for (const [name, cond] of Object.entries(skin.Conditions)) {
    for (const [value, v] of Object.entries(cond.values)) if (v.TargetJs) scripts.push([name, value, v.TargetJs]);
  }
  assert.deepEqual(scripts, [
    ["Navigation pane", "Menu button", { affects: ["^Steam$"], src: "quartz.pane.js" }],
    ["Store colors", "Match Quartz", { affects: [WEB], src: "quartz.store.js" }],
  ]);
});

// A script in the client or the store can do anything the user can, so these stay on the page.
for (const name of ["pane", "store"]) test(`the ${name} script talks to no one`, () => {
  const js = readFileSync(join(root, `quartz.${name}.js`), "utf8");
  assert.equal(js, readFileSync(join(root, "src", "scripts", `${name}.js`), "utf8"));
  assert.doesNotMatch(js, /fetch|XMLHttp|WebSocket|EventSource|sendBeacon|Image|SteamClient|\bimport\b|\beval\b|innerHTML|https?:|cookie|open\(["'`]|location/);
});

test("the sign-in window gets styles only, in every language", () => {
  const re = new RegExp(SIGN_IN);
  for (const title of ["Sign in to Steam", "Bei Steam anmelden", "Войти в Steam", "登录 Steam"]) assert.match(title, re);
  for (const title of ["Steam", "Sign in to Steam now"]) assert.doesNotMatch(title, re);
  for (const cond of Object.values(skin.Conditions)) {
    for (const v of Object.values(cond.values)) for (const a of v.TargetJs?.affects ?? []) assert.doesNotMatch("Sign in to Steam", new RegExp(a));
  }
});

test("the store script reads styles only", () => {
  const js = readFileSync(join(root, "quartz.store.js"), "utf8");
  assert.doesNotMatch(js, /querySelector|getElement|localStorage|innerText|textContent|\.value\b|\.body\b/);
});

// These windows lie over the game or the desktop, so an opaque page would cover it.
test("toasts, the find bar and the overlay get the clear sheet", () => {
  for (const re of OVERLAY) assert.equal(skin.Patches.find((p) => p.MatchRegexString === re)?.TargetCss, "quartz.overlay.css", re);
  const css = readFileSync(join(root, "quartz.overlay.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const pages = [...css.matchAll(/(?:^|\})\s*html,\s*body\s*\{([^}]*)\}/g)].filter((m) => /background/.test(m[1]));
  assert.match(pages.at(-1)[1], /background-color:\s*transparent/);
});

test("patch regexes stay in the allowed set", () => {
  assert.ok(skin.Patches.length > 0);
  for (const patch of skin.Patches) {
    assert.ok([...ALLOWED, ...OVERLAY, SIGN_IN, WEB].includes(patch.MatchRegexString), patch.MatchRegexString);
  }
});

test("the web sheet loads on Steam's pages and never on sign-in or payment", () => {
  const re = new RegExp(WEB);
  for (const url of ["https://store.steampowered.com/", "https://store.steampowered.com/app/440/", "https://steamcommunity.com/app/440", "https://help.steampowered.com/en/"]) {
    assert.ok(re.test(url), url);
  }
  for (const url of [
    "https://store.steampowered.com/login/",
    "https://store.steampowered.com/account/",
    "https://steamcommunity.com/login/home/",
    "https://checkout.steampowered.com/checkout/",
    "https://login.steampowered.com/",
    "https://www.example.com/?u=https://store.steampowered.com/",
    "https://store.steampowered.com.example.com/",
  ]) {
    assert.ok(!re.test(url), url);
  }
});

test("every referenced css file exists after the build", () => {
  for (const patch of skin.Patches) {
    for (const file of asList(patch.TargetCss)) {
      assert.ok(existsSync(join(root, file)), `missing ${file}`);
    }
  }
  for (const cond of Object.values(skin.Conditions)) {
    for (const value of Object.values(cond.values)) {
      if (!value.TargetCss) continue;
      assert.ok(existsSync(join(root, value.TargetCss.src)), `missing ${value.TargetCss.src}`);
    }
  }
});

test("conditions have valid defaults and the allowed affects list", () => {
  for (const [name, cond] of Object.entries(skin.Conditions)) {
    assert.ok(Object.hasOwn(cond.values, cond.default), `${name} default`);
    for (const value of Object.values(cond.values)) {
      const want = name === "Page footer" ? [WEB] : ON_WEB.includes(name) ? [...ALLOWED, ...OVERLAY, SIGN_IN, WEB] : ALLOWED;
      if (value.TargetCss) assert.deepEqual(value.TargetCss.affects, want, name);
    }
  }
});

test("colors.css has one :root block and every variable is named", () => {
  const css = readFileSync(join(root, skin.RootColors), "utf8");
  assert.equal(css.match(/:root\s*\{/g)?.length, 1);
  const body = css.slice(css.indexOf("{") + 1, css.lastIndexOf("}"));
  const lines = body.split("\n");
  let vars = 0;
  lines.forEach((line, i) => {
    if (!/^\s*--q-[\w-]+\s*:/.test(line)) return;
    vars += 1;
    const above = lines.slice(0, i).reverse().find((l) => l.trim() !== "");
    const block = lines.slice(0, i).join("\n");
    const lastNameAt = block.lastIndexOf("/* @name");
    const lastVarAt = Math.max(block.lastIndexOf(";"), -1);
    assert.ok(above && lastNameAt > lastVarAt, `no @name above ${line.trim()}`);
    assert.match(line, /#[0-9A-Fa-f]{6}\s*;/);
  });
  assert.ok(vars >= 5);
});

// Splits at the characters in `at` that are not inside parentheses or brackets.
function splitOutside(text, at) {
  const parts = [""];
  let depth = 0;
  for (const c of text) {
    if ("([".includes(c)) depth += 1;
    if (")]".includes(c)) depth -= 1;
    if (!depth && at.includes(c)) parts.push("");
    else parts[parts.length - 1] += c;
  }
  return parts.map((s) => s.trim()).filter(Boolean);
}
const topLevel = (list) => splitOutside(list, ",");
const lastCompound = (sel) => splitOutside(sel, " >+~\n").at(-1);

// A rule like `.a:has(.b) > .c > :not(.d)` can match any element, so Chromium
// restyles the whole window on every change. One of these made switching games
// ten times slower.
test("no rule guarded by :has() ends in a bare :not() or *", () => {
  for (const name of ["main", "menu", "popup", "friends", "overlay", "signin", "web"]) {
    const css = readFileSync(join(root, `quartz.${name}.css`), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, list] of css.matchAll(/([^{};]*:has\([^{};]*)\{/g)) {
      for (const sel of topLevel(list)) if (sel.includes(":has(")) assert.doesNotMatch(lastCompound(sel), /^(?:\*|:not\(.*\))$/s, sel);
    }
  }
});
