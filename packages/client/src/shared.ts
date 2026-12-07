/** Small helpers shared by the scripts of a published page. */

export interface ClientConfig {
  name: string;
  basePath: string;
  version: string;
  markdownUrl: string;
  searchUrl: string;
  searchOnServer: boolean;
  searchScript: string;
  /** The site's versions, newest first; empty when there is only one. */
  versions: { id: string; label: string }[];
  mermaidUrl?: string;
  mcpUrl?: string;
  /** Where the reader assistant answers, when the site has one. */
  askUrl?: string;
  assistant: boolean;
  analytics: {
    plausible?: { domain: string; src?: string };
    ga4?: { id: string };
    posthog?: { key: string; host: string };
    segment?: { key: string };
  };
}

export const config: ClientConfig = JSON.parse(document.getElementById('docs-config')?.textContent ?? '{}');

export const all = <T extends Element = HTMLElement>(selector: string, within: ParentNode = document) => [
  ...within.querySelectorAll<T>(selector),
];

export function remember(key: string, value: string, storage: 'local' | 'session' = 'local'): void {
  try {
    (storage === 'local' ? localStorage : sessionStorage).setItem(key, value);
  } catch {
    // Private windows may refuse; nothing important is lost.
  }
}

export function recall(key: string, storage: 'local' | 'session' = 'local'): string | null {
  try {
    return (storage === 'local' ? localStorage : sessionStorage).getItem(key);
  } catch {
    return null;
  }
}

export function toast(message: string, tone: 'success' | 'danger' = 'success'): void {
  const region = document.querySelector('.ds-toast-region');
  if (!region) return;
  const item = document.createElement('div');
  item.className = `ds-toast ds-toast--${tone}`;
  item.textContent = message;
  region.append(item);
  setTimeout(() => item.remove(), 2800);
}

export async function copy(text: string, done: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast('Your browser blocked copying.', 'danger');
  }
}

export function loadScript(src: string, attributes: Record<string, string> = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    for (const [name, value] of Object.entries(attributes)) script.setAttribute(name, value);
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () => reject(new Error(`Could not load ${src}`)));
    document.head.append(script);
  });
}
