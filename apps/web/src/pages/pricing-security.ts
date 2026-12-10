/**
 * `/pricing` and `/security`: what it costs and what is promised about safety.
 * Both pages state the project's standing decisions (no feature walls, no
 * seat or AI meters) rather than a price list that does not exist yet.
 */
import { cliPill, renderPage } from '../layout.ts';

export function buildPricingPage(): { path: string; title: string; llmsSummary: string; html: string } {
  const path = '/pricing';
  const title = 'Pricing';
  const description =
    'Radical pricing clarity: every MDX.new feature is free forever under Apache-2.0 self-hosted. Optional Managed Cloud charges only for hosting and enterprise assurances—never per seat or per AI credit.';

  const body = `
  <section class="hero" style="padding:56px 0 40px;">
    <div class="container">
      <div class="eyebrow">Apache-2.0 &middot; Zero feature walls</div>
      <h1>Free to self-host everything. Flat pricing if we host it for you.</h1>
      <p class="lead">
        We never lock SSO, visual editing, custom themes, OpenAPI Try-it, private docs, or AI features behind an enterprise paywall. Self-hosted and Managed Cloud run the exact same codebase.
      </p>
    </div>
  </section>

  <section class="section-tight">
    <div class="container">
      <div class="grid-2">
        <div class="card">
          <span class="pill-badge pill-good">Apache-2.0 Open Source</span>
          <h2 style="margin-top:6px;">Self-Hosted — $0 forever</h2>
          <p>Run static HTML anywhere, or deploy the Node Server + SQLite/Postgres on your own cloud or VPS.</p>
          <ul class="check-list" style="margin:14px 0;">
            <li>Unlimited editors, readers, sites, versions, and languages</li>
            <li>Visual Editor, Navigation Editor &amp; WCAG Theme Editor</li>
            <li>Private docs with OIDC SSO &amp; per-folder access labels</li>
            <li>OpenAPI 3.x generator + interactive Try-it playground</li>
            <li>BYOM Reader AI, self-hosted MCP server &amp; ⌘J Docs Agent</li>
            <li>All 6 importers (MkDocs, Mintlify, GitBook, Docusaurus, Nextra, ReadMe)</li>
          </ul>
          <div style="margin-top:auto;padding-top:10px;">
            ${cliPill('npx @mdxnew/cli init my-docs')}
          </div>
        </div>

        <div class="card">
          <span class="pill-badge">Optional managed operations</span>
          <h2 style="margin-top:6px;">Managed Cloud — Flat per project</h2>
          <p>For teams who want zero DevOps overhead while keeping full Apache-2.0 exit rights at any time.</p>
          <ul class="check-list" style="margin:14px 0;">
            <li>Zero seat meters and zero AI message/credit markups</li>
            <li>Global edge CDN, custom domains, and automatic TLS</li>
            <li>Managed PostgreSQL backups &amp; preview deployments per PR</li>
            <li>Optional enterprise SLA, data residency, and dedicated support</li>
            <li>Leave any day: your repo already holds every file and config</li>
          </ul>
          <div style="margin-top:auto;padding-top:10px;">
            <a class="btn btn-primary" href="/playground">Try live playground</a>
            <a class="btn" href="/security" style="margin-left:8px;">Read security model</a>
          </div>
        </div>
      </div>

      <div style="margin-top:36px;">
        <h2>Why no seat or AI credit meters?</h2>
        <div class="prose">
          <p>Per-seat pricing punishes teams for inviting engineers, support staff, and product managers to fix typos. Per-message AI pricing adds unpredictable bills on top of foundation models you already pay for.</p>
          <p>With MDX.new, everyone on your team can propose documentation edits through Git pull requests, and you connect your own LLM provider key directly with per-project rate limits and monthly budget caps.</p>
        </div>
      </div>
    </div>
  </section>
  `;

  return {
    path,
    title,
    llmsSummary:
      'MDX.new Pricing: $0 forever Apache-2.0 self-hosted with zero feature gates; optional flat per-project Managed Cloud with no seat, site, or AI credit meters.',
    html: renderPage({ path, title, description, section: 'pricing' }, body),
  };
}

/**
 * `/security`: the safety claims, each one matching a real mechanism in the
 * code (data-mode compiler, agent boundary, SSRF/CSRF guards, sanitizers,
 * scanners, access-scoped retrieval). Keep the wording tied to what the tests
 * actually check rather than what sounds reassuring.
 */
export function buildSecurityPage(): { path: string; title: string; llmsSummary: string; html: string } {
  const path = '/security';
  const title = 'Security Architecture';
  const description =
    'How MDX.new keeps documentation builds, visual editing, SVG uploads, custom CSS, and AI agents safe by default.';

  const body = `
  <section class="hero" style="padding:56px 0 40px;">
    <div class="container">
      <div class="eyebrow">Security by architecture</div>
      <h1>Defense in depth for docs, themes, and AI agents.</h1>
      <p class="lead">
        Documentation platforms sit on your company's domain and connect to your Git repositories. MDX.new treats security as a tested invariant, not an afterthought.
      </p>
    </div>
  </section>

  <section class="section-tight">
    <div class="container">
      <div class="grid-2">
        <div class="card">
          <h3>Data-mode compiler (zero repo code execution)</h3>
          <p>By default, building a repository never evaluates arbitrary JavaScript inside MDX files and never installs untrusted packages. Published output is static HTML with strict HTML escaping.</p>
        </div>
        <div class="card">
          <h3>Proposal-only AI agent boundary</h3>
          <p>Automated monorepo boundary tests guarantee that agent and assistant modules have zero import path to the publishing module. Agents can only open reviewable proposals—never push live—and <code>docs.config.json</code> remains read-only to agents.</p>
        </div>
        <div class="card">
          <h3>SSRF, CSRF &amp; strict HTTP headers</h3>
          <p>Server-side outbound URLs pass an SSRF guard blocking private/loopback/metadata IP ranges and DNS rebinding. State-changing routes enforce Origin/Referer CSRF checks and strict CSP, X-Frame-Options, and Referrer-Policy headers.</p>
        </div>
        <div class="card">
          <h3>Safe SVG &amp; Custom CSS sanitization</h3>
          <p>Uploaded SVGs strip <code>&lt;script&gt;</code>, <code>&lt;foreignObject&gt;</code>, <code>&lt;iframe&gt;</code>, <code>on*</code> event handlers, external URLs, and <code>DOCTYPE</code>/<code>ENTITY</code>. Custom CSS strips <code>@import</code>, <code>url(javascript:)</code>, and legacy script vectors.</p>
        </div>
        <div class="card">
          <h3>Secret scanner &amp; private-doc leak guard</h3>
          <p>Every proposed change is scanned for accidentally pasted API keys, GitHub/AWS/Stripe tokens, and private keys. If an agent reads a staff-only page, the leak guard flags any proposal that copies private lines into a public page.</p>
        </div>
        <div class="card">
          <h3>Scoped search, AI &amp; MCP + SBOM</h3>
          <p>Search indexes, Reader AI retrieval, and MCP tool responses are strictly partitioned by access label. Runtime dependencies are locked by an explicit allowlist test and exported as a CycloneDX SBOM.</p>
        </div>
      </div>

      <div class="prose" style="margin-top:36px;">
        <h2>Verified continuously</h2>
        <p>Every pull request runs automated security tests covering SSRF blocking, CSRF rejection, SVG XSS stripping, CSS sanitization, secret detection, staff-only leak prevention, agent token scoping, and module dependency boundaries.</p>
        <p><a href="/compare">Compare MDX.new with other platforms &rarr;</a></p>
      </div>
    </div>
  </section>
  `;

  return {
    path,
    title,
    llmsSummary:
      'MDX.new Security Architecture: data-mode compilation without JS execution, proposal-only AI agent boundary tests, SSRF/CSRF/HTTP security headers, SVG & custom CSS sanitization, secret scanner, leak guard, and SBOM.',
    html: renderPage({ path, title, description, section: 'security' }, body),
  };
}
