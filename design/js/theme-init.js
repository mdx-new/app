/* Runs in <head>, before first paint, so the page never flashes the wrong theme.
   Order of precedence: a saved choice, then the visitor's operating-system setting (handled in CSS). */
(function () {
  try {
    var saved = localStorage.getItem("ds-theme");
    if (saved === "light" || saved === "dark") document.documentElement.setAttribute("data-theme", saved);
  } catch (e) { /* storage can be blocked (private windows, file previews); the CSS fallback still works */ }
})();
