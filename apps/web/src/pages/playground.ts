/**
 * `/playground`: the editor and theme customizer anyone can try without an
 * account. The page is static HTML; all of the behaviour is in
 * `assets/playground.js`, which only this page loads.
 */
import { cliPill, renderPage } from '../layout.ts';

export function buildPlaygroundPage(): { path: string; title: string; llmsSummary: string; html: string } {
  const path = '/playground';
  const title = 'Live Playground';
  const description =
    'Try MDX.new directly in your browser with zero sign-up. Edit Markdown, test all 5 WCAG-verified themes, adjust colours and typography, and export theme.json.';

  const body = `
  <section class="hero" style="padding:44px 0 56px;">
    <div class="container">
      <div class="eyebrow">Zero sign-up &middot; Runs in your browser</div>
      <h1 style="font-size:clamp(30px,4vw,44px);">MDX.new Live Playground</h1>
      <p class="lead" style="margin-bottom:18px;">
        Write Markdown on the left, switch to the <strong>Theme</strong> tab to test all 5 presets and live WCAG AA contrast repair, and see instant static-docs styling on the right.
      </p>
      <div class="hero-actions" style="margin-bottom:8px;">
        ${cliPill('npx @mdxnew/cli init my-docs')}
        <button id="pg-export-theme" class="btn btn-sm" type="button">Copy theme.json</button>
        <a class="btn btn-sm" href="/templates">Explore all templates &rarr;</a>
      </div>

      <div class="pg-shell">
        <!-- Left control pane: Editor | Theme -->
        <div class="pg-panel">
          <div class="pg-panel-head">
            <div class="demo-tabs" role="tablist" aria-label="Playground mode">
              <button class="demo-tab" role="tab" aria-selected="true" data-pg-tab="editor" type="button">Markdown</button>
              <button class="demo-tab" role="tab" aria-selected="false" data-pg-tab="theme" type="button">Theme</button>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn btn-sm" type="button" data-pg-sample="quickstart">Quickstart</button>
              <button class="btn btn-sm" type="button" data-pg-sample="api">API</button>
              <button class="btn btn-sm" type="button" data-pg-sample="changelog">Changelog</button>
            </div>
          </div>

          <div id="pg-pane-editor" class="pg-panel-body">
            <label for="pg-editor" class="sr-only">Markdown source</label>
            <textarea id="pg-editor" class="pg-textarea" spellcheck="false"></textarea>
            <p class="subtle" style="margin:0;">
              Supports headings, callouts (<code>&gt; [!TIP]</code>), fenced code, <code>&lt;Steps&gt;</code>, and <code>&lt;Cards&gt;</code>.
            </p>
          </div>

          <div id="pg-pane-theme" class="pg-panel-body" hidden>
            <div class="pg-field">
              <label>Starter preset</label>
              <div class="pg-presets">
                <button class="pg-preset" type="button" data-pg-preset="proof" aria-pressed="true"><span class="pg-swatch" style="background:#06688F"></span>Proof</button>
                <button class="pg-preset" type="button" data-pg-preset="minimal" aria-pressed="false"><span class="pg-swatch" style="background:#047857"></span>Minimal</button>
                <button class="pg-preset" type="button" data-pg-preset="editorial" aria-pressed="false"><span class="pg-swatch" style="background:#9A3412"></span>Editorial</button>
                <button class="pg-preset" type="button" data-pg-preset="graphite" aria-pressed="false"><span class="pg-swatch" style="background:#4338CA"></span>Graphite</button>
                <button class="pg-preset" type="button" data-pg-preset="meadow" aria-pressed="false"><span class="pg-swatch" style="background:#15803D"></span>Meadow</button>
              </div>
            </div>

            <div class="pg-field">
              <label for="pg-accent-hex">Accent colour <span class="subtle">Try #FFEE55 to test auto-fix</span></label>
              <div style="display:flex;gap:8px;align-items:center;">
                <input id="pg-accent" type="color" value="#06688F" aria-label="Accent color picker" style="width:40px;height:34px;border:1px solid var(--border-strong);border-radius:6px;background:none;cursor:pointer;">
                <input id="pg-accent-hex" type="text" value="#06688F" style="flex:1;font-family:var(--font-mono);">
              </div>
            </div>

            <div id="pg-contrast-bar" class="pg-contrast-bar" role="status" aria-live="polite">
              <span id="pg-contrast-text">WCAG AA pass</span>
              <button id="pg-fix-contrast" class="btn btn-sm" type="button" hidden>Fix contrast</button>
            </div>

            <div class="pg-field">
              <label for="pg-width">Reading width <span id="pg-width-val" class="mono">680px</span></label>
              <input id="pg-width" type="range" min="480" max="960" step="20" value="680">
            </div>

            <div class="pg-field">
              <label for="pg-radius">Corner radius <span id="pg-radius-val" class="mono">14px</span></label>
              <input id="pg-radius" type="range" min="0" max="24" step="2" value="14">
            </div>

            <div class="pg-field">
              <label for="pg-size">Base font size <span id="pg-size-val" class="mono">15px</span></label>
              <input id="pg-size" type="range" min="13" max="19" step="1" value="15">
            </div>
          </div>
        </div>

        <!-- Right live rendered preview -->
        <div class="pg-panel">
          <div class="pg-panel-head">
            <span class="subtle mono">Live preview &middot; docs/quickstart.mdx</span>
            <button id="pg-preview-mode" class="btn btn-sm" type="button">Preview: Light</button>
          </div>
          <div id="pg-preview" class="pg-preview">
            <div id="pg-preview-content" class="pg-preview-inner"></div>
          </div>
        </div>
      </div>
    </div>
  </section>
  `;

  return {
    path,
    title,
    llmsSummary:
      'Interactive zero-signup MDX.new playground: live Markdown/MDX editor, 5 WCAG presets, accent colour picker with live WCAG AA contrast meter and 1-click Auto-fix, layout sliders, and theme.json export.',
    html: renderPage(
      {
        path,
        title,
        description,
        section: 'playground',
        scripts: ['/assets/playground.js'],
      },
      body,
    ),
  };
}
