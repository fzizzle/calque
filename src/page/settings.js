// @ts-check
// Settings: appearance, colour and text size. They live on <html> as data attributes, which
// theme.css reads, and are remembered in this browser. boot.js, in the head of index.html, applies
// them before the first paint; this module keeps them in step and runs the settings sheet.

const KEY = "calque.settings";

/** @typedef {{ theme: "system"|"light"|"dark", tint: "lilac-green"|"lilac"|"green"|"none", size: "standard"|"large" }} Settings */

/** @type {{ [K in keyof Settings]: readonly Settings[K][] }} */
const CHOICES = {
  theme: ["system", "light", "dark"],
  tint: ["lilac-green", "lilac", "green", "none"],
  size: ["standard", "large"],
};

/** @type {Settings} */
const DEFAULTS = { theme: "system", tint: "lilac-green", size: "standard" };

/** @returns {Settings} */
function load() {
  /** @type {Record<string, unknown>} */
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {}
  const pick = /** @template {keyof Settings} K @param {K} k @returns {Settings[K]} */ (k) =>
    /** @type {readonly unknown[]} */ (CHOICES[k]).includes(saved[k]) ? /** @type {Settings[K]} */ (saved[k]) : DEFAULTS[k];
  return { theme: pick("theme"), tint: pick("tint"), size: pick("size") };
}

let settings = load();

/** Put the settings on <html>, leaving out what is the default, and mark the chosen options. */
function apply() {
  const root = document.documentElement;
  if (settings.theme === "system") delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
  root.dataset.tint = settings.tint;
  if (settings.size === "large") root.dataset.size = "large";
  else delete root.dataset.size;
  for (const group of document.querySelectorAll("#settings [data-setting]")) {
    const k = /** @type {keyof Settings} */ (/** @type {HTMLElement} */ (group).dataset.setting);
    for (const b of group.querySelectorAll("button")) {
      const on = String(b.dataset.value === settings[k]);
      b.setAttribute(b.getAttribute("role") === "radio" ? "aria-checked" : "aria-pressed", on);
    }
  }
}

/** @param {keyof Settings} k @param {string} v */
function choose(k, v) {
  if (!(/** @type {readonly string[]} */ (CHOICES[k]).includes(v))) return;
  settings = { ...settings, [k]: v };
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {}
  apply();
}

/** The settings as a query string, so a report opened from the page looks the same. */
export function settingsQuery() {
  const q = new URLSearchParams();
  if (settings.theme !== DEFAULTS.theme) q.set("theme", settings.theme);
  if (settings.tint !== DEFAULTS.tint) q.set("colour", settings.tint);
  if (settings.size !== DEFAULTS.size) q.set("size", settings.size);
  return q;
}

export function initSettings() {
  const sheet = /** @type {HTMLElement} */ (document.getElementById("settings"));
  const opener = /** @type {HTMLButtonElement} */ (document.getElementById("settingsOpen"));

  const open = () => {
    const r = opener.getBoundingClientRect();
    sheet.style.left = `${Math.max(8, r.left)}px`;
    sheet.style.top = `${r.bottom + 14}px`;
    sheet.hidden = false;
    opener.setAttribute("aria-expanded", "true");
    /** @type {HTMLElement|null} */ (sheet.querySelector('[aria-pressed="true"], [aria-checked="true"]'))?.focus();
  };
  const close = (refocus = true) => {
    if (sheet.hidden) return;
    sheet.hidden = true;
    opener.setAttribute("aria-expanded", "false");
    if (refocus) opener.focus();
  };

  opener.addEventListener("click", () => (sheet.hidden ? open() : close()));
  sheet.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    const group = /** @type {HTMLElement|null} */ (b?.closest("[data-setting]") ?? null);
    if (b && group) choose(/** @type {keyof Settings} */ (group.dataset.setting), b.dataset.value ?? "");
  });
  // Keys pressed in settings stay in settings: the drawing's shortcuts (Space, A, Delete…) don't fire.
  sheet.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
    e.stopPropagation();
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === ",") {
      e.preventDefault();
      if (sheet.hidden) open();
      else close();
    }
  });
  document.addEventListener("pointerdown", (e) => {
    const t = /** @type {Node} */ (e.target);
    if (!sheet.hidden && !sheet.contains(t) && !opener.contains(t)) close(false);
  });
  window.addEventListener("resize", () => close(false));
  apply();
}
