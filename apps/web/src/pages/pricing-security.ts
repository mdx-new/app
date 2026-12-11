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
    'Every feature is free to run yourself under Apache-2.0. Paid hosting, when it opens, will charge for hosting and assurances only, never per seat or per AI credit.';

  const body = `
  <section class="hero" style="padding:56px 0 40px;">
    <div class="container">
      <div class="eyebrow">Apache-2.0 &middot; No feature walls</div>
      <h1>Free to run yourself. You would only pay for hosting.</h1>
      <p class="lead">
        Sign-in, visual editing, themes, OpenAPI Try-it, private docs and the AI features are not kept for a paid plan. Hosting it for you is the only thing we would charge for, and that service is planned, not open yet.
      </p>
    </div>
  </section>

  <section class="section-tight">
    <div class="container">
      <div class="grid-2">
        <div class="card">
          <span class="pill-badge pill-good">Apache-2.0 open source</span>
          <h2 style="margin-top:6px;">Run it yourself: free</h2>
          <p>Serve the static site from any host, or run the Node server with SQLite or Postgres on your own machine or VPS.</p>
          <ul class="check-list" style="margin:14px 0;">
            <li>As many editors, readers, sites, versions and languages as you like</li>
            <li>Visual editor, navigation editor and the checked theme editor</li>
            <li>Private docs with OIDC sign-in and per-folder access rules</li>
            <li>OpenAPI generator and the interactive Try-it panel</li>
            <li>Reader answers with your own model, an MCP server and the ⌘J agent</li>
            <li>Six importers: MkDocs, Mintlify, GitBook, Docusaurus, Nextra and ReadMe</li>
          </ul>
          <div style="margin-top:auto;padding-top:10px;">
            ${cliPill('npx @mdxnew/cli init my-docs')}
          </div>
        </div>

        <div class="card">
          <span class="pill-badge">Planned</span>
          <h2 style="margin-top:6px;">Hosted for you: not open yet</h2>
          <p>For teams who would rather not run a server, while keeping the right to leave at any time. This service does not exist yet.</p>
          <ul class="check-list" style="margin:14px 0;">
            <li>No per-seat charge and no markup on AI messages</li>
            <li>A global CDN, custom domains and automatic certificates</li>
            <li>Managed database backups and a preview of every pull request</li>
            <li>Support, an SLA and data residency as options</li>
            <li>Leaving is one clone: your repository already holds every file</li>
          </ul>
          <div style="margin-top:auto;padding-top:10px;">
            <a class="btn btn-primary" href="/playground">Try the playground</a>
            <a class="btn" href="/security" style="margin-left:8px;">Read the security page</a>
          </div>
        </div>
      </div>

      <div style="margin-top:56px;">
        <h2>Why no per-seat or AI-credit charges?</h2>
        <div class="prose">
          <p>A per-seat price punishes a team for letting support staff or product managers fix a typo. Charging per AI message adds an unpredictable bill on top of the model you already pay for.</p>
          <p>Here, anyone on the team can propose a documentation edit through a Git pull request, and you connect your own model key directly, with rate limits and a monthly cap per project.</p>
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
  const title = 'Security';
  const description =
    'How MDX.new keeps builds, editing, uploads, custom CSS and AI agents safe: no code execution, proposal-only agents, checked outbound addresses, sanitizers and secret scanning.';

  const body = `
  <section class="hero" style="padding:56px 0 40px;">
    <div class="container">
      <div class="eyebrow">Security</div>
      <h1>How MDX.new keeps your docs and agents safe.</h1>
      <p class="lead">
        Documentation sits on your domain and connects to your Git repository, so the safeguards are covered by tests rather than promised here.
      </p>
    </div>
  </section>

  <section class="section-tight">
    <div class="container">
      <div class="grid-2">
        <div class="card">
          <h3>Your repository's code is never run</h3>
          <p>Building reads MDX as data: the JavaScript inside it is never evaluated, and nothing from the repository is installed. What comes out is static HTML, escaped.</p>
        </div>
        <div class="card">
          <h3>Agents can only propose</h3>
          <p>A test in the repository fails if agent or assistant code gains any import path to the publishing module. Agents open proposals for review, never push to the live branch, and <code>docs.config.json</code> stays read-only to them.</p>
        </div>
        <div class="card">
          <h3>Outbound addresses checked, cross-site writes refused</h3>
          <p>An address you configure must be http(s) with no embedded password. Cloud metadata, link-local, loopback and private addresses are refused, unless the operator allows a local model. The check reads the address as written, so a name that resolves to a private address is a known limit.</p>
          <p>A change sent with your cookie must come from the dashboard's own origin. Every response carries a strict Content-Security-Policy and frame and referrer rules.</p>
        </div>
        <div class="card">
          <h3>Uploaded SVG and custom CSS are sanitized</h3>
          <p>Uploaded SVGs have <code>&lt;script&gt;</code>, <code>&lt;foreignObject&gt;</code>, <code>&lt;iframe&gt;</code>, <code>on*</code> event handlers, external URLs and <code>DOCTYPE</code> and <code>ENTITY</code> declarations removed. Custom CSS has <code>@import</code>, <code>url(javascript:)</code> and legacy script vectors removed.</p>
        </div>
        <div class="card">
          <h3>Secret scanner and private-page leak guard</h3>
          <p>Every proposed change is scanned for accidentally pasted API keys, GitHub/AWS/Stripe tokens, and private keys. If an agent reads a staff-only page, the leak guard flags any proposal that copies private lines into a public page.</p>
        </div>
        <div class="card">
          <h3>Search, answers and MCP respect access</h3>
          <p>Search indexes, answer retrieval and MCP tool responses are partitioned by access label. Runtime dependencies are locked by an allowlist test and exported as a CycloneDX software bill of materials.</p>
        </div>
      </div>

      <div class="prose" style="margin-top:56px;">
        <h2>Checked by tests</h2>
        <p>Every pull request runs tests for blocked outbound addresses, refused cross-site writes, stripped SVG scripts, sanitized CSS, detected secrets, staff-only text kept out of public pages, token scopes, and module boundaries.</p>
        <p>It has not had an outside security audit yet. If you find a problem, the disclosure policy is in <code>SECURITY.md</code>.</p>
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
