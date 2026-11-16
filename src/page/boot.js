// @ts-check
// Settings are applied before the first paint, so the page never flashes the wrong colours. This is
// a plain blocking script in the head, not a module, and it can't import settings.js, which reads
// the same key once the page has loaded.
try {
  const s = JSON.parse(localStorage.getItem("calque.settings") || "{}");
  const r = document.documentElement;
  if (s.theme === "light" || s.theme === "dark") r.dataset.theme = s.theme;
  if (["lilac-green", "lilac", "green", "none"].includes(s.tint)) r.dataset.tint = s.tint;
  if (s.size === "large") r.dataset.size = "large";
} catch {}
