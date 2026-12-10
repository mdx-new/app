/**
 * Strict SVG sanitizer for user-uploaded diagrams and icons.
 * Removes scripts, event handlers, foreignObject, embedded objects, and unsafe URIs.
 */
const DANGEROUS_ELEMENTS =
  /<\s*(script|foreignObject|iframe|object|embed|applet|meta|link|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>|<\s*(script|foreignObject|iframe|object|embed|applet|meta|link|base)\b[^>]*\/?\s*>/gi;

const EVENT_HANDLER_ATTR = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const UNSAFE_URI_ATTR =
  /\s+(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript|vbscript|data|https?):[^"]*"|'\s*(?:javascript|vbscript|data|https?):[^']*')/gi;
const CSS_URL_SCRIPT = /url\s*\(\s*(['"]?)\s*(?:javascript|vbscript|data):[^)]*\)/gi;

export function sanitizeSvg(raw: string): string {
  const trimmed = raw.trim();
  if (!/^<(?:!DOCTYPE\s+svg|\?xml[\s\S]*?\?>\s*<svg|svg)\b/i.test(trimmed)) {
    throw new Error('Only valid SVG markup is allowed.');
  }
  const cleaned = trimmed
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<!ENTITY[^>]*>/gi, '')
    .replace(DANGEROUS_ELEMENTS, '')
    .replace(EVENT_HANDLER_ATTR, '')
    .replace(UNSAFE_URI_ATTR, '')
    .replace(CSS_URL_SCRIPT, '')
    .trim();
  if (!cleaned.toLowerCase().includes('<svg')) {
    throw new Error('The uploaded file does not contain a valid <svg> root.');
  }
  return `${cleaned}\n`;
}
