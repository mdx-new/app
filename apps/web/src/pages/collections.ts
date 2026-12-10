/**
 * The pages that come in families - comparisons, migration guides and features.
 *
 * Each family has one index page and one page per entry, all built from the
 * plain data in `../data/`: adding a competitor, an importer or a feature is
 * a data entry, never a new page file.
 */
import { COMPARISONS, type ComparisonItem } from '../data/comparisons.ts';
import { FEATURES, type FeatureDetail } from '../data/features.ts';
import { MIGRATIONS, type MigrationGuide } from '../data/migrations.ts';
import { cliPill, esc, renderPage } from '../layout.ts';

/** One finished page: where it lives, what it is called, and its HTML. */
export interface BuiltPage {
  path: string;
  title: string;
  /** One sentence for `llms.txt`, so an agent can choose a page without reading it. */
  llmsSummary: string;
  html: string;
}

/** `/compare`: the matrix of every competitor and links to each full comparison. */
export function buildCompareIndexPage(): BuiltPage {
  const path = '/compare';
  const title = 'Compare Documentation Platforms';
  const description =
    'Honest, factual comparisons between MDX.new and Mintlify, GitBook, MkDocs, ReadMe, Docusaurus, and Fumadocs.';

  const matrixRows = COMPARISONS.map(
    (c) => `<tr>
      <td><strong><a href="/compare/${c.slug}">${esc(c.competitor)}</a></strong></td>
      <td>${esc(c.badge)}</td>
      <td>${esc(c.rows[0]?.competitor ?? '')}</td>
      <td>${c.migrateSlug ? `<a href="/migrate/${c.migrateSlug}">1-command guide &rarr;</a>` : 'Manual / Markdown'}</td>
    </tr>`,
  ).join('');

  const cards = COMPARISONS.map(
    (c) => `<a class="card card-link" href="/compare/${c.slug}">
      <span class="pill-badge">${esc(c.badge)}</span>
      <h3>${esc(c.headline)}</h3>
      <p>${esc(c.summary)}</p>
      <span class="card-meta">Read full comparison &rarr;</span>
    </a>`,
  ).join('');

  const body = `
  <section class="hero" style="padding:56px 0 40px;">
    <div class="container">
      <div class="eyebrow">Honest comparisons</div>
      <h1>How MDX.new compares to other docs platforms.</h1>
      <p class="lead">Every tool makes real trade-offs. Here is where MDX.new fits best—and when another platform is the better call.</p>
    </div>
  </section>

  <section class="section-tight">
    <div class="container">
      <div class="table-wrap" style="margin-bottom:32px;">
        <table>
          <thead>
            <tr>
              <th>Platform</th>
              <th>Primary difference</th>
              <th>Their model</th>
              <th>Migration path</th>
            </tr>
          </thead>
          <tbody>${matrixRows}</tbody>
        </table>
      </div>
      <div class="grid-3">${cards}</div>
    </div>
  </section>
  `;

  return {
    path,
    title,
    llmsSummary:
      'Overview comparison matrix between MDX.new and Mintlify, GitBook, MkDocs, ReadMe, Docusaurus, and Fumadocs.',
    html: renderPage({ path, title, description, section: 'compare' }, body),
  };
}

/**
 * One competitor, `/compare/<slug>`: the area-by-area table plus an honest
 * pair of lists - when MDX.new is the right choice and when it is not.
 */
export function buildComparisonPage(c: ComparisonItem): BuiltPage {
  const path = `/compare/${c.slug}`;
  const title = c.headline;
  const description = c.summary;

  const rows = c.rows
    .map(
      (r) => `<tr>
      <td><strong>${esc(r.area)}</strong></td>
      <td>${esc(r.mdxnew)}</td>
      <td>${esc(r.competitor)}</td>
    </tr>`,
    )
    .join('');

  const body = `
  <section class="hero" style="padding:56px 0 40px;">
    <div class="container">
      <div class="eyebrow"><a href="/compare" style="color:inherit;">Compare</a> &middot; ${esc(c.badge)}</div>
      <h1>${esc(c.headline)}</h1>
      <p class="lead">${esc(c.summary)}</p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="/playground">Try MDX.new live</a>
        ${c.migrateSlug ? `<a class="btn" href="/migrate/${c.migrateSlug}">1-command migration guide &rarr;</a>` : ''}
      </div>
    </div>
  </section>

  <section class="section-tight">
    <div class="container">
      <div class="table-wrap" style="margin-bottom:32px;">
        <table>
          <thead>
            <tr>
              <th style="width:24%;">Area</th>
              <th style="width:38%;">MDX.new</th>
              <th style="width:38%;">${esc(c.competitor)}</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>

      <div class="grid-2">
        <div class="card">
          <h3>Choose MDX.new when</h3>
          <ul class="check-list">
            ${c.whenChooseUs.map((item) => `<li>${esc(item)}</li>`).join('')}
          </ul>
        </div>
        <div class="card">
          <h3>Choose ${esc(c.competitor)} when</h3>
          <ul style="margin:0;padding-left:18px;color:var(--text-2);font-size:14px;display:grid;gap:10px;">
            ${c.whenChooseThem.map((item) => `<li>${esc(item)}</li>`).join('')}
          </ul>
        </div>
      </div>
    </div>
  </section>
  `;

  return {
    path,
    title,
    llmsSummary: `${c.headline}: ${c.summary}`,
    html: renderPage({ path, title, description, section: 'compare' }, body),
  };
}

/** `/migrate`: one card per importer, with the command it runs. */
export function buildMigrateIndexPage(): BuiltPage {
  const path = '/migrate';
  const title = 'Migration Guides';
  const description =
    'Move your existing docs from MkDocs, Mintlify, GitBook, Docusaurus, Nextra, or ReadMe into MDX.new with a single CLI command.';

  const cards = MIGRATIONS.map(
    (m) => `<a class="card card-link" href="/migrate/${m.slug}">
      ${m.slug === 'mkdocs' ? '<span class="pill-badge pill-warn">May 2027 EOL path</span>' : '<span class="pill-badge">1-command importer</span>'}
      <h3>${esc(m.source)}</h3>
      <p>${esc(m.summary)}</p>
      <span class="card-meta"><code>docs import ${m.slug}</code> &rarr;</span>
    </a>`,
  ).join('');

  const body = `
  <section class="hero" style="padding:56px 0 40px;">
    <div class="container">
      <div class="eyebrow">Clean-room importers</div>
      <h1>Migrate in one command.</h1>
      <p class="lead">Keep your Markdown history, callouts, tabs, redirects, and navigation structure intact when moving to MDX.new.</p>
    </div>
  </section>

  <section class="section-tight">
    <div class="container">
      <div class="grid-3">${cards}</div>
    </div>
  </section>
  `;

  return {
    path,
    title,
    llmsSummary:
      'MDX.new Migration Guides: 1-command clean-room importers from MkDocs, Mintlify, GitBook, Docusaurus, Nextra, and ReadMe.',
    html: renderPage({ path, title, description, section: 'migrate' }, body),
  };
}

/**
 * One importer, `/migrate/<slug>`: the exact command, what converts on its
 * own, and what a person should check after importing.
 */
export function buildMigrationPage(m: MigrationGuide): BuiltPage {
  const path = `/migrate/${m.slug}`;
  const title = m.headline;
  const description = m.summary;

  const body = `
  <section class="hero" style="padding:56px 0 36px;">
    <div class="container">
      <div class="eyebrow"><a href="/migrate" style="color:inherit;">Migrate</a> &middot; ${esc(m.source)}</div>
      <h1>${esc(m.headline)}</h1>
      <p class="lead">${esc(m.summary)}</p>
      <div class="hero-actions">
        ${cliPill(m.command)}
        <a class="btn" href="/playground">Try live playground</a>
      </div>
      ${m.note ? `<div class="mock-callout reading" style="margin-top:16px;"><strong>Note:</strong> ${esc(m.note)}</div>` : ''}
    </div>
  </section>

  <section class="section-tight">
    <div class="container">
      <div class="grid-2">
        <div class="card">
          <h3>Converted automatically</h3>
          <ul class="check-list">
            ${m.converted.map((item) => `<li>${esc(item)}</li>`).join('')}
          </ul>
        </div>
        <div class="card">
          <h3>After import</h3>
          <ol style="margin:0;padding-left:20px;color:var(--text-2);font-size:14px;display:grid;gap:10px;">
            ${m.verifySteps.map((item) => `<li>${esc(item)}</li>`).join('')}
          </ol>
        </div>
      </div>
    </div>
  </section>
  `;

  return {
    path,
    title,
    llmsSummary: `${m.headline} (${m.command}): ${m.summary}`,
    html: renderPage({ path, title, description, section: 'migrate' }, body),
  };
}

/** `/features`: every capability, each linking to its own page. */
export function buildFeaturesIndexPage(): BuiltPage {
  const path = '/features';
  const title = 'Features';
  const description =
    'Explore every MDX.new capability: visual editing, unlimited WCAG theming, BYOM Reader AI & MCP, safe ⌘J Agent, private docs with OIDC SSO, OpenAPI Try-it, and feedback/changelog.';

  const cards = FEATURES.map(
    (f) => `<a class="card card-link" href="/features/${f.slug}">
      <h3>${esc(f.name)}</h3>
      <p>${esc(f.tagline)}</p>
      <span class="card-meta">Read details &rarr;</span>
    </a>`,
  ).join('');

  const body = `
  <section class="hero" style="padding:56px 0 40px;">
    <div class="container">
      <div class="eyebrow">Every feature Apache-2.0</div>
      <h1>Built for speed, clarity, and team ownership.</h1>
      <p class="lead">Everything below ships in the open-source self-hosted build—zero feature gating.</p>
    </div>
  </section>

  <section class="section-tight">
    <div class="container">
      <div class="grid-3">${cards}</div>
    </div>
  </section>
  `;

  return {
    path,
    title,
    llmsSummary:
      'MDX.new Feature Index: Visual Editor, Theme Engine, Reader AI & MCP, Safe Docs Agent, Private Docs, OpenAPI Try-it, and Feedback/Changelog.',
    html: renderPage({ path, title, description, section: 'features' }, body),
  };
}

/** One capability, `/features/<slug>`: a card per point, plus an example if it has one. */
export function buildFeaturePage(f: FeatureDetail): BuiltPage {
  const path = `/features/${f.slug}`;
  const title = f.name;
  const description = f.summary;

  const body = `
  <section class="hero" style="padding:56px 0 40px;">
    <div class="container">
      <div class="eyebrow"><a href="/features" style="color:inherit;">Features</a></div>
      <h1>${esc(f.name)}</h1>
      <p class="lead">${esc(f.summary)}</p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="/playground">Try live playground</a>
        <a class="btn" href="/pricing">Self-host free (Apache-2.0)</a>
      </div>
    </div>
  </section>

  <section class="section-tight">
    <div class="container">
      <div class="grid-2">
        ${f.bullets
          .map(
            (b) => `<div class="card">
          <h3>${esc(b.title)}</h3>
          <p>${esc(b.body)}</p>
        </div>`,
          )
          .join('')}
      </div>
      ${f.cliOrCode ? `<div style="margin-top:28px;max-width:560px;"><div class="subtle mono" style="margin-bottom:6px;">Example config</div><pre><code>${esc(f.cliOrCode)}</code></pre></div>` : ''}
    </div>
  </section>
  `;

  return {
    path,
    title,
    llmsSummary: `${f.name}: ${f.tagline}`,
    html: renderPage({ path, title, description, section: 'features' }, body),
  };
}
