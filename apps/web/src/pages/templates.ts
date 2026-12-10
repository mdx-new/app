/**
 * `/templates`: the five starter looks and the ten page templates, with a
 * live light/dark preview of the chosen preset.
 */
import { cliPill, esc, renderPage } from '../layout.ts';

/** The five presets, as the gallery describes them; `id` matches the theme's preset name. */
const SITE_PRESETS = [
  {
    id: 'proof',
    name: 'Proof',
    swatch: '#06688F',
    tagline: 'Signature Geist Serif headings & crisp blue accent — balanced for technical docs.',
  },
  {
    id: 'minimal',
    name: 'Minimal',
    swatch: '#047857',
    tagline: 'Sharp monochrome surfaces with emerald focus — ideal for developer SDKs and CLIs.',
  },
  {
    id: 'editorial',
    name: 'Editorial',
    swatch: '#9A3412',
    tagline: 'Warm paper canvas and serif display type — built for handbooks and long-form guides.',
  },
  {
    id: 'graphite',
    name: 'Graphite',
    swatch: '#4338CA',
    tagline: 'Neutral architectural slate with indigo accents and crisp corners.',
  },
  {
    id: 'meadow',
    name: 'Meadow',
    swatch: '#15803D',
    tagline: 'Calm organic greens with soft rounded cards for approachable help centers.',
  },
];

/** The ten starter pages the editor offers; `type` is the front-matter page type. */
const PAGE_TEMPLATES = [
  {
    name: 'Quickstart',
    type: 'tutorial',
    summary: 'Prerequisites, numbered install & first-call steps, copyable CLI snippet, and next-step cards.',
  },
  {
    name: 'API Endpoint',
    type: 'reference',
    summary:
      'Method/path badge, auth header callout, parameter table, multi-language request examples, and response schemas.',
  },
  {
    name: 'How-to Guide',
    type: 'how-to',
    summary: 'Goal-oriented task steps with verification checks and edge-case notes.',
  },
  {
    name: 'Tutorial',
    type: 'tutorial',
    summary: 'End-to-end learning walkthrough with file tree, checkpoints, and working code.',
  },
  {
    name: 'Reference',
    type: 'reference',
    summary: 'Structured options table, defaults, environment variables, and return shapes.',
  },
  {
    name: 'Explanation',
    type: 'explanation',
    summary: 'Architecture context, trade-offs, diagrams, and design rationale.',
  },
  {
    name: 'Migration Guide',
    type: 'how-to',
    summary: 'Breaking changes summary, before/after code diffs, and rollout checklist.',
  },
  {
    name: 'Troubleshooting',
    type: 'how-to',
    summary: 'Symptom-to-cause sections, diagnostic commands, and known fixes.',
  },
  {
    name: 'Changelog',
    type: 'changelog',
    summary: 'Date-stamped release sections grouped by Added, Changed, and Fixed.',
  },
  {
    name: 'Blank',
    type: 'blank',
    summary: 'Clean frontmatter-only canvas when you want to write from scratch.',
  },
];

export function buildTemplatesPage(): { path: string; title: string; llmsSummary: string; html: string } {
  // The preview is one sample page whose colours are swapped by the script when
  // a preset is picked, so every preset is shown on identical content.
  const path = '/templates';
  const title = 'Themes & Page Templates';
  const description =
    'Explore all 5 WCAG-verified MDX.new starter themes with live Light/Dark previews plus all 10 built-in Diátaxis and developer page templates.';

  const presetButtons = SITE_PRESETS.map(
    (p, idx) =>
      `<button class="pg-preset" type="button" data-tpl-preset="${p.id}" aria-pressed="${idx === 0 ? 'true' : 'false'}"><span class="pg-swatch" style="background:${p.swatch}"></span>${esc(p.name)}</button>`,
  ).join('');

  const pageCards = PAGE_TEMPLATES.map(
    (t) => `<div class="card">
      <span class="pill-badge">${esc(t.type)}</span>
      <h3>${esc(t.name)}</h3>
      <p>${esc(t.summary)}</p>
    </div>`,
  ).join('');

  const body = `
  <section class="hero" style="padding:56px 0 40px;">
    <div class="container">
      <div class="eyebrow">5 WCAG Presets &middot; 10 Page Templates</div>
      <h1>Start clean, then customize every detail.</h1>
      <p class="lead">Every theme preset is verified against WCAG 2.2 AA contrast in both Light and Dark modes. Switch presets below to preview live.</p>
      <div class="hero-actions">
        ${cliPill('npx @mdxnew/cli init my-docs')}
        <a class="btn btn-primary" href="/playground">Customize in Playground</a>
      </div>
    </div>
  </section>

  <section class="section-tight">
    <div class="container">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:18px;">
        <div class="pg-presets" style="max-width:520px;width:100%;">${presetButtons}</div>
        <button id="tpl-mode-toggle" class="btn btn-sm" type="button">Preview: Light</button>
      </div>

      <div id="tpl-preview-frame" class="tpl-preview-frame">
        <div class="grid-2" style="align-items:center;">
          <div>
            <div data-tpl-accent style="font-family:var(--font-mono);font-size:12px;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:8px;">Getting started</div>
            <h2 data-tpl-heading style="margin:0 0 10px;font-size:32px;">Verify webhook signatures</h2>
            <p data-tpl-muted style="margin:0 0 16px;">Check the HMAC-SHA256 header on every incoming request before processing the payload. All presets maintain 4.5:1+ contrast across headings, links, and code blocks.</p>
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;">
              <div data-tpl-card style="padding:14px;border:1px solid;border-radius:12px;">
                <strong style="display:block;margin-bottom:4px;">Quickstart</strong>
                <span data-tpl-muted style="font-size:13px;">Send your first event in 2 minutes.</span>
              </div>
              <div data-tpl-card style="padding:14px;border:1px solid;border-radius:12px;">
                <strong style="display:block;margin-bottom:4px;">API Reference</strong>
                <span data-tpl-muted style="font-size:13px;">Interactive Try-it from OpenAPI.</span>
              </div>
            </div>
          </div>
          <div>
            <div data-tpl-card style="padding:18px;border:1px solid;border-radius:12px;">
              <div data-tpl-muted style="font-family:var(--font-mono);font-size:12px;margin-bottom:8px;">theme.json</div>
              <pre style="margin:0;"><code id="tpl-config-snippet">{\n  "preset": "proof"\n}</code></pre>
            </div>
          </div>
        </div>
      </div>

      <div class="grid-3" style="margin-top:20px;">
        ${SITE_PRESETS.map(
          (p) =>
            `<div class="card"><div style="display:flex;align-items:center;gap:10px;"><span class="pg-swatch" style="background:${p.swatch}"></span><h3 style="margin:0;">${esc(p.name)}</h3></div><p>${esc(p.tagline)}</p></div>`,
        ).join('')}
      </div>
    </div>
  </section>

  <section class="section">
    <div class="container">
      <div class="eyebrow">Built into Studio &amp; CLI</div>
      <h2>10 rich page templates</h2>
      <p class="lead">Skip blank-page friction. Every template drops structured frontmatter, headings, callouts, and components straight into a new Markdown file.</p>
      <div class="grid-3" style="margin-top:20px;">${pageCards}</div>
    </div>
  </section>
  `;

  return {
    path,
    title,
    llmsSummary:
      'MDX.new Theme & Page Template Gallery: live Light/Dark previews of 5 WCAG-verified themes (Proof, Minimal, Editorial, Graphite, Meadow) and all 10 built-in page templates.',
    html: renderPage({ path, title, description, section: 'templates' }, body),
  };
}
