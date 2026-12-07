// Applies the saved light or dark choice before the first paint, so the screen never flashes.
(() => {
  try {
    const theme = localStorage.getItem('studio.theme');
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  } catch {
    // Storage can be blocked; the system setting is used instead.
  }
})();
