/**
 * Draws a formula written in TeX as MathML, which browsers and screen readers understand
 * without any script. It happens once, during the build.
 */
import temml from 'temml';
import { escapeHtml } from './escape.ts';

export function formula(tex: string, block: boolean): string {
  let html: string;
  try {
    // `annotate` keeps the TeX inside the formula, so copying it gives something useful.
    html = temml.renderToString(tex, { displayMode: block, annotate: true, throwOnError: true });
  } catch {
    // A mistake in a formula shows the formula's own text instead of stopping the build.
    html = `<code>${escapeHtml(tex)}</code>`;
  }
  return block
    ? `<div class="docs-math" tabindex="0" role="group" aria-label="Formula">${html}</div>`
    : `<span class="docs-math">${html}</span>`;
}
