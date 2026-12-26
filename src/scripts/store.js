// Recolors the store and community parts whose class names change with every Steam release. It
// reads the page's own style rules, finds the blue greys and repeats those rules in Quartz's
// colors. Text, forms and the network are never touched.
const COLOR = /rgba?\(([^)]+)\)/g;
const HEX = /#([\da-f]{6})\b/gi;
const TEXT = /^(?:color|fill|stroke|-webkit-text-fill-color)$/;
const SURFACE = /^(?:background-(?:color|image)|--(?:[\w-]+-)?background(?:-[\w-]+)?)$/;
// Steam's green and blue buttons keep these names while their classes change.
const BUTTON = /--basebuttons-(green|blue)-label/;
const LINE = /^(?:border-(?:top|right|bottom|left)|outline)-color$/;

const pick = (steps, light) => steps.find(([below]) => light < below)?.[1];
const SURFACES = [[22, "--q-bg-sunken"], [32, "--q-bg-base"], [50, "--q-surface-card"], [90, "--q-surface-hover"], [150, "--q-stroke-control"]];
const TEXTS = [[60], [160, "--q-text-tertiary"], [222, "--q-text-secondary"], [256, "--q-text-primary"]];
const LINES = [[70, "--q-stroke-subtle"], [150, "--q-stroke-control"]];

function role(name, r, g, b, alpha) {
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const vivid = b - r > 90;
  if (TEXT.test(name)) return vivid && light > 60 ? "--q-accent-text" : pick(TEXTS, light);
  if (LINE.test(name)) return vivid ? "--q-accent-fill" : pick(LINES, light);
  // A solid bright blue carries white text, so it stays. A faint one is a button's fill.
  if (vivid && light > 85) return alpha < 0.5 ? "--q-stroke-control" : undefined;
  return pick(SURFACES, light);
}

function recolor(name, value) {
  const plain = value.replace(HEX, (_, hex) => `rgb(${hex.match(/../g).map((part) => parseInt(part, 16)).join(", ")})`);
  const next = plain.replace(COLOR, (all, parts) => {
    const [r, g, b, a = 1] = parts.split(/[\s,/]+/).map(Number);
    const blue = b - r > 5 && b >= g && g >= r - 6;
    const to = blue && a > 0 ? role(name, r, g, b, a) : undefined;
    if (!to) return all;
    return a < 1 ? `color-mix(in srgb, var(${to}) ${Math.round(a * 100)}%, transparent)` : `var(${to})`;
  });
  return next === plain ? value : next;
}

function declarations(style) {
  const out = [];
  for (const name of style) {
    if (!TEXT.test(name) && !SURFACE.test(name) && !LINE.test(name) && name !== "text-transform") continue;
    const value = style.getPropertyValue(name);
    const next = value === "uppercase" ? "none" : recolor(name, value);
    if (next !== value) out.push(`${name}:${next}${style.getPropertyPriority(name) && " !important"}`);
  }
  return out.join(";");
}

function button(rule) {
  const kind = BUTTON.exec(rule.cssText)?.[1];
  if (!kind) return "";
  const [face, on] = kind === "green" ? ["--q-play-face", "--q-on-play"] : ["--q-accent-fill", "--q-on-accent"];
  if (rule.selectorText.includes(":hover")) return `--q-button-face:var(${face}-hover)`;
  return `background:var(--q-button-face,var(${face}));color:var(${on});border-radius:var(--q-radius-control);text-shadow:none`;
}

function rewrite(rules) {
  let css = "";
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule) {
      const body = button(rule) || declarations(rule.style);
      if (body) css += `${rule.selectorText}{${body}}\n`;
    } else if (rule instanceof CSSGroupingRule) {
      const inner = rewrite(rule.cssRules);
      if (inner) css += `${rule.cssText.slice(0, rule.cssText.indexOf("{"))}{${inner}}\n`;
    }
  }
  return css;
}

const seen = new WeakSet();

function run() {
  let css = "";
  for (const sheet of document.styleSheets) {
    if (seen.has(sheet) || !sheet.href) continue;
    seen.add(sheet);
    try {
      css += rewrite(sheet.cssRules);
    } catch {
      // The browser keeps this sheet closed. Its class names are fixed, so quartz.web.css has them.
    }
  }
  if (!css) return;
  const own = new CSSStyleSheet();
  own.replaceSync(css);
  document.adoptedStyleSheets.push(own);
}

run();
// The store loads more styles as you move around in it.
document.addEventListener("load", (event) => {
  if (event.target instanceof HTMLLinkElement) run();
}, true);
