/**
 * The landing page: the pitch, a live mock of the product, the reasons to
 * switch, the one-command migrations, the pricing stance, the limits, and the
 * FAQ. It is the only page with structured data, because it is the one a search
 * engine treats as the product's front door.
 */
import { cliPill, renderPage, SITE_ORIGIN } from '../layout.ts';

export function buildHomePage(): { path: string; title: string; llmsSummary: string; html: string } {
  const path = '/';
  const title = 'MDX.new — Open-source documentation in plain Git files';
  const description =
    'Fast, customizable, open-source documentation platform built on plain Markdown files in Git. Visual Studio, WCAG-checked theming, OpenAPI Try-it, BYOM AI & MCP, Apache-2.0.';

  // Two schemas: SoftwareApplication tells a crawler what the product is (and
  // that it is free), FAQPage mirrors the questions further down the page. Each
  // answer must say the same thing as the visible FAQ, or a search engine may
  // ignore the markup - so edit them together.
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'MDX.new',
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Cross-platform',
      license: 'https://www.apache.org/licenses/LICENSE-2.0',
      url: SITE_ORIGIN,
      description,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Are any features locked behind a paid enterprise tier?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'No. Every product feature—Visual Studio, Theme Editor, Private Docs with OIDC SSO, Reader AI, MCP server, OpenAPI Try-it, and the safe Cmd+J Agent—runs in the Apache-2.0 self-hosted build.',
          },
        },
        {
          '@type': 'Question',
          name: 'Can the documentation agent edit my live site directly?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'No. Every agent edit becomes a reviewable diff proposal in Changes and opens a Git pull request only when a human approves it.',
          },
        },
        {
          '@type': 'Question',
          name: 'How fast are published MDX.new sites?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Published pages are static HTML with no frontend framework runtime, tested in CI against budgets of under 50 KB JavaScript and 35 KB CSS.',
          },
        },
      ],
    },
  ];

  const body = `
  <section class="hero">
    <div class="container">
      <div class="eyebrow">Apache-2.0 Open Source &middot; Plain files in Git</div>
      <h1 style="max-width:780px;">Documentation that stays in your repo, loads in milliseconds, and bends to your brand.</h1>
      <p class="lead">
        MDX.new compiles plain Markdown and OpenAPI specs into static HTML under 50 KB of JavaScript—paired with a visual Git editor, WCAG-checked theme engine, self-hosted MCP, and a safe proposal-only AI agent.
      </p>
      <div class="hero-actions">
        ${cliPill('npx @mdxnew/cli init my-docs')}
        <a class="btn btn-primary" href="/playground">Try live playground</a>
        <a class="btn" href="/compare">Compare platforms</a>
      </div>
      <div class="proof-strip" aria-label="Core guarantees">
        <span><i class="proof-dot"></i> &lt; 50 KB JS &amp; &lt; 35 KB CSS budgets</span>
        <span><i class="proof-dot"></i> Zero framework runtime on published pages</span>
        <span><i class="proof-dot"></i> WCAG 2.2 AA checked themes</span>
        <span><i class="proof-dot"></i> 0 seat or AI credit meters</span>
      </div>

      <!-- Interactive 4-tab live demo switcher -->
      <div class="demo-shell" data-tab-group>
        <div class="demo-bar">
          <div class="demo-tabs" role="tablist" aria-label="Product views">
            <button class="demo-tab" role="tab" aria-selected="true" aria-controls="demo-docs" id="tab-docs" type="button">Published Docs</button>
            <button class="demo-tab" role="tab" aria-selected="false" aria-controls="demo-editor" id="tab-editor" type="button">Visual Editor</button>
            <button class="demo-tab" role="tab" aria-selected="false" aria-controls="demo-theme" id="tab-theme" type="button">Theme Editor</button>
            <button class="demo-tab" role="tab" aria-selected="false" aria-controls="demo-ai" id="tab-ai" type="button">Ask-AI &amp; MCP</button>
          </div>
          <a class="subtle" href="/playground" style="font-weight:500;">Open full interactive playground &rarr;</a>
        </div>

        <div class="demo-panel is-active" role="tabpanel" id="demo-docs" aria-labelledby="tab-docs">
          <div class="mock-grid">
            <div class="mock-sidebar">
              <div class="mock-sidebar-title">API Reference</div>
              <div class="mock-nav-item">Overview</div>
              <div class="mock-nav-item active"><span>Send an event</span><span class="mock-badge">POST</span></div>
              <div class="mock-nav-item"><span>Get delivery</span><span class="mock-badge">GET</span></div>
              <div class="mock-sidebar-title" style="margin-top:14px;">Guides</div>
              <div class="mock-nav-item">Quickstart</div>
              <div class="mock-nav-item">Verify signatures</div>
            </div>
            <div class="mock-article">
              <h4>Send an event</h4>
              <p>Queues an event for delivery to every subscribed endpoint. Generated automatically from your OpenAPI 3.x spec with zero build plugins.</p>
              <div class="mock-callout">
                <strong>TIP</strong> &middot; Every published page also ships a plain <code>.md</code> endpoint and appears in <code>/llms.txt</code> for coding agents.
              </div>
              <pre><code>curl -X POST https://api.kestrel.example/v3/events \\
  -H "Authorization: Bearer $API_KEY" \\
  -d '{"type":"invoice.paid","data":{"id":"inv_42"}}'</code></pre>
            </div>
            <div class="mock-rail">
              <h5>Try it &middot; POST /events</h5>
              <div class="subtle" style="margin-bottom:4px;">Endpoint URL</div>
              <input class="mock-input" type="text" readonly value="https://api.kestrel.example/v3/events" aria-label="Sample endpoint URL">
              <div class="subtle" style="margin-bottom:4px;">Authorization</div>
              <input class="mock-input" type="text" readonly value="Bearer kst_live_••••" aria-label="Sample authorization header">
              <div style="display:flex;gap:6px;margin-top:6px;">
                <span class="pill-badge pill-good">202 Accepted &middot; 48 ms</span>
              </div>
            </div>
          </div>
        </div>

        <div class="demo-panel" role="tabpanel" id="demo-editor" aria-labelledby="tab-editor">
          <div class="mock-grid">
            <div class="mock-sidebar">
              <div class="mock-sidebar-title">Studio</div>
              <div class="mock-nav-item">Pages</div>
              <div class="mock-nav-item">Navigation</div>
              <div class="mock-nav-item active"><span>Changes</span><span class="mock-badge">2</span></div>
              <div class="mock-nav-item">Theme</div>
            </div>
            <div class="mock-article">
              <h4>Review proposal &middot; Diff | Live Preview</h4>
              <p>Non-engineers edit blocks visually or reorder sidebar folders in Navigation. Every edit becomes a clean, source-preserving Git diff—never a mystery database overwrite.</p>
              <div style="display:grid;gap:6px;margin-bottom:12px;">
                <span class="mock-diff-del">- title: Getting started</span>
                <span class="mock-diff-add">+ title: Quickstart in 2 minutes</span>
                <span class="mock-diff-add">+ description: Install the SDK and send your first webhook event.</span>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <span class="pill-badge pill-good">Secret scan: 0 findings</span>
                <span class="pill-badge">Leak guard: public-safe</span>
                <span class="pill-badge">Links: all valid</span>
              </div>
            </div>
            <div class="mock-rail">
              <h5>Ask agent &middot; ⌘J</h5>
              <p class="subtle" style="margin:0 0 10px;">"Audit SEO descriptions and add a redirect from /old-guide to /quickstart."</p>
              <div style="display:grid;gap:6px;">
                <span class="pill-badge">audit_seo &middot; ok</span>
                <span class="pill-badge">add_redirect &middot; ok</span>
                <span class="pill-badge pill-good">Proposed 2 changes</span>
              </div>
            </div>
          </div>
        </div>

        <div class="demo-panel" role="tabpanel" id="demo-theme" aria-labelledby="tab-theme">
          <div class="mock-grid">
            <div class="mock-sidebar">
              <div class="mock-sidebar-title">5 WCAG Presets</div>
              <div class="mock-nav-item active">Proof (Serif + Blue)</div>
              <div class="mock-nav-item">Minimal (Monochrome)</div>
              <div class="mock-nav-item">Editorial (Warm Paper)</div>
              <div class="mock-nav-item">Graphite (Indigo)</div>
              <div class="mock-nav-item">Meadow (Organic)</div>
            </div>
            <div class="mock-article">
              <h4>Quick or Full mode—always accessible</h4>
              <p>Dial in 9 light/dark palette colours, body/heading/mono fonts, base font size, reading width, corner radius, density, and sanitized custom CSS.</p>
              <div class="mock-callout">
                <strong>WCAG AA auto-fix</strong> &middot; Pick a low-contrast colour like <code>#FFEE55</code> on white and click <strong>Fix contrast</strong> to shift lightness in OKLCH to <code>#7B7106</code> (4.8:1) automatically.
              </div>
              <a class="btn btn-sm" href="/playground">Try the live Theme Editor &rarr;</a>
            </div>
            <div class="mock-rail">
              <h5>theme.json</h5>
              <pre style="padding:10px;font-size:11px;"><code>{
  "preset": "minimal",
  "readingWidth": 720,
  "radiusPx": 8,
  "callouts": "bar"
}</code></pre>
            </div>
          </div>
        </div>

        <div class="demo-panel" role="tabpanel" id="demo-ai" aria-labelledby="tab-ai">
          <div class="mock-grid">
            <div class="mock-sidebar">
              <div class="mock-sidebar-title">Endpoints</div>
              <div class="mock-nav-item active">POST /api/assistant</div>
              <div class="mock-nav-item">MCP over HTTP / stdio</div>
              <div class="mock-nav-item">/llms.txt</div>
              <div class="mock-nav-item">/*.md raw pages</div>
            </div>
            <div class="mock-article">
              <h4>Grounded answers, zero AI tax</h4>
              <p>Connect your own OpenAI, Anthropic, or local OpenAI-compatible model. Reader AI cites exact page sections, abstains when your docs do not cover a question, and respects private-folder permissions.</p>
              <pre><code># Run a local MCP server for Claude Code or Cursor
npx @mdxnew/cli mcp ./my-docs</code></pre>
            </div>
            <div class="mock-rail">
              <h5>MCP Tools</h5>
              <p class="subtle" style="margin:0 0 6px;"><code>search_docs</code> — BM25 typo-tolerant</p>
              <p class="subtle" style="margin:0 0 6px;"><code>read_page</code> — exact Markdown</p>
              <p class="subtle" style="margin:0;"><code>list_pages</code> — versioned tree</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- Core Pillars -->
  <section class="section">
    <div class="container">
      <div class="eyebrow">Why teams switch</div>
      <h2>Everything you expect from modern docs, without the lock-in.</h2>
      <p class="lead">One TypeScript codebase gives you a static CLI, an optional self-hosted Server, and a visual Studio over your own Git repository.</p>
      <div class="grid-3">
        <a class="card card-link" href="/features/visual-editor">
          <h3>Visual Editor &amp; Navigation</h3>
          <p>Source-preserving visual block editor, visual sidebar ordering, safe SVG upload, and 10 rich starter page templates—every edit opens a clean Git PR.</p>
          <span class="card-meta">Learn more &rarr;</span>
        </a>
        <a class="card card-link" href="/features/theme-customization">
          <h3>Unlimited Safe Theming</h3>
          <p>5 WCAG-verified presets plus granular Light/Dark palettes, custom fonts, reading width, corner radius, callout styles, and 1-click OKLCH contrast repair.</p>
          <span class="card-meta">Learn more &rarr;</span>
        </a>
        <a class="card card-link" href="/features/api-reference">
          <h3>OpenAPI &amp; Interactive Try-It</h3>
          <p>Generate multi-language API docs straight from OpenAPI 3.x with a lightweight in-browser request playground and 1-click Copy cURL.</p>
          <span class="card-meta">Learn more &rarr;</span>
        </a>
        <a class="card card-link" href="/features/documentation-agent">
          <h3>Safe ⌘J Docs Agent</h3>
          <p>Press ⌘J anywhere in Studio to write pages, restyle theme.json, organize nav, add redirects, or audit SEO—always as a reviewable proposal.</p>
          <span class="card-meta">Learn more &rarr;</span>
        </a>
        <a class="card card-link" href="/features/reader-ai-mcp">
          <h3>BYOM Reader AI &amp; MCP</h3>
          <p>Bring your own model with inline citations and honest abstention, plus a self-hostable versioned MCP server and automatic /llms.txt.</p>
          <span class="card-meta">Learn more &rarr;</span>
        </a>
        <a class="card card-link" href="/features/private-docs">
          <h3>Private Docs &amp; OIDC SSO</h3>
          <p>Mix public guides and staff-only runbooks in one repo. Search shards, AI answers, and MCP respect per-folder access labels automatically.</p>
          <span class="card-meta">Learn more &rarr;</span>
        </a>
      </div>
    </div>
  </section>

  <!-- 1-Command Migrations -->
  <section class="section">
    <div class="container">
      <div class="eyebrow">One-command migration</div>
      <h2>Bring your existing docs in minutes.</h2>
      <p class="lead">Clean-room importers convert your config, navigation, callouts, tabs, and redirects automatically—including a direct path off Material for MkDocs ahead of its May 2027 EOL.</p>
      <div class="grid-3">
        <a class="card card-link" href="/migrate/mkdocs">
          <span class="pill-badge pill-warn">May 2027 EOL path</span>
          <h3>From MkDocs</h3>
          <p>Converts <code>mkdocs.yml</code>, admonitions, tabs, and nested nav into clean MDX.new files.</p>
          <span class="card-meta"><code>docs import mkdocs</code> &rarr;</span>
        </a>
        <a class="card card-link" href="/migrate/mintlify">
          <h3>From Mintlify</h3>
          <p>Converts <code>docs.json</code> / <code>mint.json</code>, components, OpenAPI specs, and redirects.</p>
          <span class="card-meta"><code>docs import mintlify</code> &rarr;</span>
        </a>
        <a class="card card-link" href="/migrate/gitbook">
          <h3>From GitBook</h3>
          <p>Converts <code>SUMMARY.md</code>, hints, and tabs back into plain Git-owned Markdown.</p>
          <span class="card-meta"><code>docs import gitbook</code> &rarr;</span>
        </a>
        <a class="card card-link" href="/migrate/docusaurus">
          <h3>From Docusaurus</h3>
          <p>Converts sidebars, category metadata, and admonitions—and drops the React runtime.</p>
          <span class="card-meta"><code>docs import docusaurus</code> &rarr;</span>
        </a>
        <a class="card card-link" href="/migrate/nextra">
          <h3>From Nextra</h3>
          <p>Maps <code>_meta.json</code> ordering and components cleanly without Next.js maintenance.</p>
          <span class="card-meta"><code>docs import nextra</code> &rarr;</span>
        </a>
        <a class="card card-link" href="/migrate/readme">
          <h3>From ReadMe</h3>
          <p>Imports ReadMe Markdown exports and OpenAPI specs into Git with interactive Try-it.</p>
          <span class="card-meta"><code>docs import readme</code> &rarr;</span>
        </a>
      </div>
    </div>
  </section>

  <!-- Radical Pricing Clarity -->
  <section class="section">
    <div class="container">
      <div class="eyebrow">Pricing without surprises</div>
      <h2>Self-host every feature for $0. Pay only if you want us to host it.</h2>
      <p class="lead">No feature walls between open source and Cloud. No per-seat taxes, no per-site multipliers, and no AI message meters.</p>
      <div class="grid-2">
        <div class="card">
          <span class="pill-badge pill-good">Apache-2.0 &middot; Forever free</span>
          <h3 style="font-size:22px;margin-top:4px;">Self-Hosted</h3>
          <p>Run static HTML on any CDN, or deploy the single-container Node Server + SQLite/Postgres on your own infrastructure.</p>
          <ul class="check-list" style="margin-top:8px;">
            <li>All features unlocked: Studio, Theme Editor, OpenAPI Try-it, Private Docs, OIDC SSO, Reader AI, MCP, and ⌘J Agent</li>
            <li>Unlimited editors, projects, versions, and languages</li>
            <li>Bring your own LLM keys with zero markup</li>
          </ul>
          <div style="margin-top:14px;">
            <a class="btn btn-primary" href="/playground">Try playground now</a>
          </div>
        </div>
        <div class="card">
          <span class="pill-badge">Optional managed operations</span>
          <h3 style="font-size:22px;margin-top:4px;">Managed Cloud</h3>
          <p>Same Apache-2.0 codebase—operated for you with global CDN, automatic SSL, managed backups, and enterprise assurances.</p>
          <ul class="check-list" style="margin-top:8px;">
            <li>Flat per-project hosting—never charged per seat or per AI credit</li>
            <li>Zero lock-in: eject to self-hosted any day with one git pull</li>
            <li>Optional enterprise SLA, data residency, and dedicated support</li>
          </ul>
          <div style="margin-top:14px;">
            <a class="btn" href="/pricing">See full pricing philosophy &rarr;</a>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- Honest Limits & Trade-offs (boat.dev style) -->
  <section class="section">
    <div class="container">
      <div class="reading">
        <div class="eyebrow">Honest trade-offs</div>
        <h2>What MDX.new deliberately does not do.</h2>
        <p class="lead">Good engineering tools tell you where their boundaries are before you adopt them.</p>
        <div class="prose">
          <ul>
            <li><strong>No arbitrary JavaScript execution in data mode:</strong> By default, MDX.new compiles Markdown/MDX safely without evaluating repo JavaScript. If your docs rely on full embedded React apps per page, Docusaurus or Fumadocs is a better fit.</li>
            <li><strong>No real-time multiplayer cursors:</strong> Editing flows through Git branches and pull requests rather than a proprietary collaborative document database. That keeps your repo as the single source of truth.</li>
            <li><strong>Bring your own AI model key:</strong> Reader AI and the ⌘J documentation agent call the provider you configure (OpenAI, Anthropic, or local OpenAI-compatible). We do not bundle hidden AI credits into a metered plan.</li>
            <li><strong>No silent AI publishing:</strong> The built-in agent cannot push directly to your live site. Every change lands in <em>Changes</em> for human review first.</li>
          </ul>
        </div>
      </div>
    </div>
  </section>

  <!-- FAQ -->
  <section class="section">
    <div class="container">
      <div class="eyebrow">FAQ</div>
      <h2>Common questions</h2>
      <div class="faq-list" style="margin-top:20px;">
        <details class="faq-item" open>
          <summary>Are any features locked behind a paid enterprise tier?</summary>
          <p>No. Every product feature—Visual Studio, Theme Editor, Private Docs with OIDC SSO, Reader AI, MCP server, OpenAPI Try-it, and the safe ⌘J Agent—is Apache-2.0 and runs self-hosted.</p>
        </details>
        <details class="faq-item">
          <summary>Can the documentation agent edit my live site directly?</summary>
          <p>No. Architectural boundary tests ensure agent code has zero path to the publishing pipeline. Every edit creates a reviewable diff proposal in Changes and opens a pull request only when approved.</p>
        </details>
        <details class="faq-item">
          <summary>Do I need MDX.new Server just to host public docs?</summary>
          <p>No. <code>npx @mdxnew/cli build</code> outputs plain static HTML, CSS, JS, and a sharded static BM25 search index that you can host on Cloudflare Pages, GitHub Pages, Netlify, Vercel, or S3. Add the Server only when you want Studio, private docs/SSO, Reader AI, feedback, or hosted MCP.</p>
        </details>
        <details class="faq-item">
          <summary>How does MDX.new enforce accessibility and speed?</summary>
          <p>Every theme preset and custom palette is checked against WCAG 2.2 AA contrast (4.5:1) with 1-click OKLCH auto-fix, and automated CI tests enforce strict asset budgets (&lt; 50 KB JS, &lt; 35 KB CSS) across Chromium, Firefox, and WebKit.</p>
        </details>
      </div>
    </div>
  </section>
  `;

  return {
    path,
    title,
    llmsSummary:
      'MDX.new home page: Apache-2.0 open-source documentation platform built on plain Markdown files in Git, sub-50KB JS static output, Visual Studio, WCAG-checked theme engine, OpenAPI Try-it, BYOM AI & MCP, and honest trade-offs.',
    html: renderPage({ path, title, description, jsonLd }, body),
  };
}
