// The button that opens and closes the navigation pane, as in Windows. Wide and narrow windows
// each remember their own choice.
const root = document.documentElement;
const wide = matchMedia("(min-width: 1400px)");
const key = () => (wide.matches ? "quartz-pane-wide" : "quartz-pane-narrow");

const button = document.createElement("button");
button.id = "quartz-pane";
button.type = "button";
button.setAttribute("aria-label", "Navigation");

function show(open) {
  root.dataset.quartzPane = open ? "open" : "closed";
  button.setAttribute("aria-expanded", String(open));
}

// Storage can be blocked. The button then still works, it just forgets.
function stored(value) {
  try {
    if (value) localStorage.setItem(key(), value);
    return localStorage.getItem(key());
  } catch {
    return null;
  }
}

function restore() {
  const saved = stored();
  show(saved ? saved === "open" : wide.matches);
}

button.addEventListener("click", () => {
  const open = root.dataset.quartzPane !== "open";
  stored(open ? "open" : "closed");
  show(open);
});
wide.addEventListener("change", restore);

if (!document.getElementById(button.id)) {
  document.body.prepend(button);
  restore();
}
