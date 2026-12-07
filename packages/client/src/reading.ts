/**
 * What a reader chose in "Reading settings". Shared by the script that runs before the page
 * is drawn and by the menu itself, so both apply a choice the same way.
 */
const SCALES: Record<string, string> = { small: '0.94', large: '1.14' };

export interface Reading {
  theme: string;
  text: string;
  leading: string;
  wrap: string;
}

export function readingChoices(): Reading {
  const get = (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null; // Storage can be blocked; the defaults are fine.
    }
  };
  return {
    theme: get('docs-theme') ?? document.documentElement.dataset.defaultTheme ?? 'system',
    text: get('docs-text') ?? 'normal',
    leading: get('docs-leading') ?? 'normal',
    wrap: get('docs-wrap') ?? 'off',
  };
}

export function applyReading({ theme, text, leading, wrap }: Reading): void {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
  if (SCALES[text]) root.style.setProperty('--reading-scale', SCALES[text]);
  else root.style.removeProperty('--reading-scale');
  if (leading === 'relaxed') root.style.setProperty('--reading-leading', '1.85');
  else root.style.removeProperty('--reading-leading');
  if (wrap === 'on') root.dataset.wrap = 'on';
}
