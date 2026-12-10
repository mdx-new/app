/**
 * The landing page: the pitch, a live mock of the product, the reasons to
 * switch, the one-command migrations, the pricing stance, the limits, and the
 * FAQ. It is the only page with structured data, because it is the one a search
 * engine treats as the product's front door.
 */
import { cliPill, renderPage, SITE_ORIGIN } from '../layout.ts';

export function buildHomePage(): { path: string; title: string; llmsSummary: string; html: string } {
  const path = '/';
  const title = 'MDX.new: open-source documentation from your own files';
  const description =
    'Write documentation as Markdown in your Git repository. MDX.new builds a fast static site from it, with a visual editor, themes, search, answers and agent tools you can run yourself. Apache-2.0.';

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
          name: 'Are any features kept for a paid tier?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'No. Everything, from the Studio and theme editor to private docs with OIDC sign-in, reader answers, the MCP server, OpenAPI Try-it and the Cmd+J agent, is in the Apache-2.0 build you run yourself.',
          },
        },
        {
          '@type': 'Question',
          name: 'Can the documentation agent edit my live site directly?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'No. Agent code has no path to the publishing pipeline, and a test enforces that. An edit becomes a proposal in Changes, and a pull request only when a person approves it.',
          },
        },
        {
          '@type': 'Question',
          name: 'How fast are published MDX.new sites?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Published pages are static HTML with no frontend framework, held by automated tests to budgets of under 50 KB of JavaScript and 35 KB of CSS.',
          },
        },
      ],
    },
  ];

  const body = `
  <section class="hero">
    <div class="container">
      <div class="eyebrow">Open source, Apache-2.0</div>
      <h1 style="max-width:780px;">Documentation that lives in your repository.</h1>
      <p class="lead">
        MDX.new reads the Markdown and OpenAPI files you already have and builds a fast static site from them. The visual editor, themes, search, answers and MCP tools are there when you want them, and you can run all of it on your own machine.
      </p>
      <div class="hero-actions">
        ${cliPill('npx @mdxnew/cli init my-docs')}
        <a class="btn btn-primary" href="/playground">Try it in the playground</a>
        <a class="btn" href="/compare">Compare with other tools</a>
      </div>
      <div class="proof-strip" aria-label="What the build promises">
        <span><i class="proof-dot"></i> Under 50 KB of JavaScript, 35 KB of CSS</span>
        <span><i class="proof-dot"></i> No framework on the published page</span>
        <span><i class="proof-dot"></i> Themes checked for WCAG 2.2 AA contrast</span>
        <span><i class="proof-dot"></i> No per-seat or AI-credit meters</span>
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
          <a class="subtle" href="/playground" style="font-weight:500;">Open the full playground &rarr;</a>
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
              <p>Queues an event for delivery to every subscribed endpoint. This page is generated from your OpenAPI spec; there is nothing to install.</p>
              <div class="mock-callout">
                <strong>Good to know</strong> &middot; Every published page is also served as plain Markdown and listed in <code>/llms.txt</code>, so coding agents can read it too.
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
              <p>Edit blocks visually, or reorder the sidebar in Navigation. Each edit becomes a small Git diff you can review, not a database overwrite.</p>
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
              <h5>Ask the agent &middot; ⌘J</h5>
              <p class="subtle" style="margin:0 0 10px;">"Check the page descriptions and add a redirect from /old-guide to /quickstart."</p>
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
              <h4>Change a little, or everything</h4>
              <p>Nine colours per mode, fonts for text, headings and code, text size, reading width, corners, spacing, and your own CSS.</p>
              <div class="mock-callout">
                <strong>Contrast check</strong> &middot; A hard-to-read colour like <code>#FFEE55</code> on white is named with its measured ratio, and <strong>Fix contrast</strong> moves it in OKLCH until it passes.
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
              <h4>Answers with your own model</h4>
              <p>Connect OpenAI, Anthropic or any compatible model, including one running on your machine. Answers cite the page they came from, say so when the documentation does not cover a question, and never show a page the reader may not open.</p>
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
      <div class="eyebrow">What you get</div>
      <h2>A complete documentation platform you can own.</h2>
      <p class="lead">One codebase: a static site builder, an optional server, and a visual editor, all working on your own Git repository.</p>
      <div class="grid-3">
        <a class="card card-link" href="/features/visual-editor">
          <h3>Visual editor and navigation</h3>
          <p>Edit blocks of a page visually or reorder the sidebar, upload an SVG safely, and start from ten page templates. Every edit opens a Git pull request.</p>
          <span class="card-meta">Read more &rarr;</span>
        </a>
        <a class="card card-link" href="/features/theme-customization">
          <h3>Themes you can change completely</h3>
          <p>Five presets that pass WCAG, plus every colour in light and dark, your own fonts, reading width, corners and callout styles, with one-click contrast repair.</p>
          <span class="card-meta">Read more &rarr;</span>
        </a>
        <a class="card card-link" href="/features/api-reference">
          <h3>API reference from OpenAPI</h3>
          <p>Generate the API pages from your OpenAPI spec in several languages, with a Try-it panel that sends the request from the browser and copies a curl command.</p>
          <span class="card-meta">Read more &rarr;</span>
        </a>
        <a class="card card-link" href="/features/documentation-agent">
          <h3>A documentation agent</h3>
          <p>Press ⌘J in Studio to write pages, restyle the theme, organize navigation, add redirects or check for stale pages. It can only propose; a person approves.</p>
          <span class="card-meta">Read more &rarr;</span>
        </a>
        <a class="card card-link" href="/features/reader-ai-mcp">
          <h3>Answers and agent tools</h3>
          <p>Bring your own model for reader answers with citations and honest abstention, and give coding agents a versioned MCP server and an automatic /llms.txt.</p>
          <span class="card-meta">Read more &rarr;</span>
        </a>
        <a class="card card-link" href="/features/private-docs">
          <h3>Private pages and single sign-on</h3>
          <p>Keep public guides and staff-only runbooks in one repository. Search, answers and MCP tools all respect per-folder access rules.</p>
          <span class="card-meta">Read more &rarr;</span>
        </a>
      </div>
    </div>
  </section>

  <!-- 1-Command Migrations -->
  <section class="section">
    <div class="container">
      <div class="eyebrow">Moving over</div>
      <h2>Bring your existing docs with you.</h2>
      <p class="lead">Each importer reads a project pulled to disk and converts its configuration, navigation, callouts, tabs and redirects. Material for MkDocs reaches the end of its life in May 2027, so its users have a direct path off it.</p>
      <div class="grid-3">
        <a class="card card-link" href="/migrate/mkdocs">
          <span class="pill-badge pill-warn">May 2027 EOL path</span>
          <h3>From MkDocs</h3>
          <p>Converts <code>mkdocs.yml</code>, admonitions, tabs and nested navigation.</p>
          <span class="card-meta"><code>docs import mkdocs</code> &rarr;</span>
        </a>
        <a class="card card-link" href="/migrate/mintlify">
          <h3>From Mintlify</h3>
          <p>Converts <code>docs.json</code> or <code>mint.json</code>, components, OpenAPI specs and redirects.</p>
          <span class="card-meta"><code>docs import mintlify</code> &rarr;</span>
        </a>
        <a class="card card-link" href="/migrate/gitbook">
          <h3>From GitBook</h3>
          <p>Converts <code>SUMMARY.md</code>, hints and tabs back into plain Markdown in your repository.</p>
          <span class="card-meta"><code>docs import gitbook</code> &rarr;</span>
        </a>
        <a class="card card-link" href="/migrate/docusaurus">
          <h3>From Docusaurus</h3>
          <p>Converts sidebars, category metadata and admonitions, and leaves the React runtime behind.</p>
          <span class="card-meta"><code>docs import docusaurus</code> &rarr;</span>
        </a>
        <a class="card card-link" href="/migrate/nextra">
          <h3>From Nextra</h3>
          <p>Keeps your <code>_meta.json</code> ordering and components, without Next.js to maintain.</p>
          <span class="card-meta"><code>docs import nextra</code> &rarr;</span>
        </a>
        <a class="card card-link" href="/migrate/readme">
          <h3>From ReadMe</h3>
          <p>Imports ReadMe's Markdown and OpenAPI specs into Git, with the Try-it panel kept.</p>
          <span class="card-meta"><code>docs import readme</code> &rarr;</span>
        </a>
      </div>
    </div>
  </section>

  <!-- What it costs -->
  <section class="section">
    <div class="container">
      <div class="eyebrow">What it costs</div>
      <h2>Every feature is free to run yourself. Hosting is the only thing we would charge for.</h2>
      <p class="lead">There is no feature wall between the open-source build and the hosted service, no per-seat charge, and no meter on AI messages. Managed hosting is planned, not open yet, so today you run it yourself.</p>
      <div class="grid-2">
        <div class="card">
          <span class="pill-badge pill-good">Apache-2.0 &middot; Free</span>
          <h3 style="font-size:22px;margin-top:4px;">Run it yourself</h3>
          <p>Serve the static site from any host, or run the single Node server with SQLite or Postgres on your own machine.</p>
          <ul class="check-list" style="margin-top:8px;">
            <li>Everything included: Studio, theme editor, OpenAPI Try-it, private docs, OIDC sign-in, reader answers, MCP and the ⌘J agent</li>
            <li>As many editors, projects, versions and languages as you like</li>
            <li>Your own model keys, with no markup</li>
          </ul>
          <div style="margin-top:14px;">
            <a class="btn btn-primary" href="/playground">Try the playground</a>
          </div>
        </div>
        <div class="card">
          <span class="pill-badge">Planned</span>
          <h3 style="font-size:22px;margin-top:4px;">Hosted for you</h3>
          <p>The same code, operated by us: a global CDN, automatic certificates, backups and the assurances a company needs. Not open yet.</p>
          <ul class="check-list" style="margin-top:8px;">
            <li>A flat price per project, never per seat or per AI credit</li>
            <li>No lock-in: your repository already holds every file, so leaving is one clone</li>
            <li>Enterprise support, SLA and data residency as options</li>
          </ul>
          <div style="margin-top:14px;">
            <a class="btn" href="/pricing">What we think about pricing &rarr;</a>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- Honest Limits & Trade-offs (boat.dev style) -->
  <section class="section">
    <div class="container">
      <div class="reading">
        <div class="eyebrow">What it does not do</div>
        <h2>Where MDX.new stops.</h2>
        <p class="lead">A tool should tell you its limits before you adopt it.</p>
        <div class="prose">
          <ul>
            <li><strong>It does not run the JavaScript in your pages.</strong> Content is built as data by default, never executed. If your docs need a full React app on every page, Docusaurus or Fumadocs fits that better.</li>
            <li><strong>It does not have real-time collaborative cursors.</strong> Editing goes through Git branches and pull requests, not a shared document database. That is what keeps your repository the single source of truth.</li>
            <li><strong>It does not include an AI model.</strong> Reader answers and the agent call the provider you configure, with your own key. Nothing is bundled into a metered plan.</li>
            <li><strong>It does not let AI publish.</strong> The agent cannot reach your live site. Every change waits in <em>Changes</em> for a person to approve it.</li>
            <li><strong>It is not finished.</strong> Nothing is published to a package registry or a container registry yet, and it has only been tested in Chrome, not with a screen reader or on real phones.</li>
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
          <summary>Are any features kept for a paid tier?</summary>
          <p>No. Everything, from the Studio and theme editor to private docs with OIDC sign-in, reader answers, the MCP server, OpenAPI Try-it and the ⌘J agent, is in the Apache-2.0 build you run yourself.</p>
        </details>
        <details class="faq-item">
          <summary>Can the documentation agent edit my live site directly?</summary>
          <p>No. Agent code has no path to the publishing pipeline, and a test enforces that. An edit becomes a proposal in Changes, and a pull request only when a person approves it.</p>
        </details>
        <details class="faq-item">
          <summary>Do I need the server just to host public docs?</summary>
          <p>No. <code>npx @mdxnew/cli build</code> writes plain HTML, CSS, JavaScript and a search index you can put on Cloudflare Pages, GitHub Pages, Netlify, Vercel or S3. Add the server when you want Studio, private docs and sign-in, reader answers, feedback or hosted MCP.</p>
        </details>
        <details class="faq-item">
          <summary>How are speed and accessibility kept?</summary>
          <p>Every theme preset and custom palette is checked against WCAG 2.2 AA contrast, with one-click repair, and automated tests hold published pages to budgets of under 50 KB of JavaScript and 35 KB of CSS. The checks have run in Chromium, Firefox and WebKit; a screen reader has not yet tested the site.</p>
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
