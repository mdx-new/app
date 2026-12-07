/** Everything that goes into a page passes through these, so text can never become markup. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Builds ` name="value"` pairs. Missing and false values are left out. */
export function attributes(values: Record<string, string | number | boolean | null | undefined>): string {
  return Object.entries(values)
    .map(([name, value]) => {
      if (value === null || value === undefined || value === false) return '';
      return value === true ? ` ${name}` : ` ${name}="${escapeHtml(String(value))}"`;
    })
    .join('');
}

/** Refuses addresses that would run code when clicked or loaded. */
export function safeUrl(url: string): string {
  // Browsers ignore spaces and control characters inside the scheme, so ignore them too.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: that is exactly what must be stripped.
  const compact = url.replace(/[\u0000- ]/g, '');
  return /^(javascript|vbscript|data):/i.test(compact) ? '#' : url;
}
