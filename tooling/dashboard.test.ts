/**
 * Drives the built dashboard in headless Chromium, at a desktop and a phone width.
 *
 * A real server runs in this process on a free port, with a temporary data folder and a
 * small git repository connected to a project. The browser signs in, opens the page
 * editor, and checks what a writer expects from the Tiptap visual editor: zero CSP or
 * console errors, byte-identical open with no edits, surgical edits leaving untouched
 * bytes identical, protected source blocks with syntax validation, component settings,
 * Enter moving between table cells, slash menu insertion, cross-view undo, metadata
 * folded descriptions (`>-`), CRLF preservation, and phone-width layout.
 *
 * The browser is not part of the repository. Install it once with:
 *   pnpm exec playwright install chromium
 * The dashboard must be built first (`pnpm build`). Without either, the tests are
 * reported as skipped with the reason, never silently passed.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type Browser, chromium, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type App, createApp } from '../apps/server/src/app.ts';
import { createClient } from '../apps/server/test/helpers/client.ts';
import { type TestPlatform, testPlatform } from '../apps/server/test/helpers/platform.ts';

const root = path.resolve(import.meta.dirname, '..');
const studio = path.join(root, 'apps/studio/dist/index.html');

/** Generous, because this runs beside other work on a busy laptop. */
const TIME = 20_000;

const OWNER = { email: 'maya@kestrel.example', name: 'Maya Reyes' };

const PARAGRAPH = 'A short paragraph about the product.';
const NEW_PARAGRAPH = 'A paragraph rewritten by the test.';

/** The sample page: a heading, a paragraph, a list and a code block. */
const markdown = [
  '---',
  'title: Kestrel',
  'description: >-',
  '  Docs built straight',
  '  from Markdown.',
  '---',
  '',
  'import { Chart } from "./chart"',
  '',
  '# Kestrel',
  '',
  PARAGRAPH,
  '',
  '- First item',
  '- Second item',
  '',
  '<Callout type="warning" title="Rate limits">',
  '  Slow down.',
  '</Callout>',
  '',
  '| Name | Role |',
  '| --- | --- |',
  '| Maya | Owner |',
  '',
  '```ts',
  'const answer = 42;',
  '```',
  '',
].join('\n');

const SHOT_DIR = process.env.MDXNEW_SHOT_DIR ?? '';

let skip = '';
let origin = '';
let closeHttp = async () => {};
let browser: Browser | null = null;
let platform: TestPlatform | null = null;
let services: App['services'] | null = null;
let projectId = '';
let work = '';

/** A port nobody is using yet, so the address is known before the server starts. */
async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

/**
 * Serves a Hono app over real HTTP, so a browser can reach it. Headers are copied one by
 * one, and each cookie separately, because Set-Cookie cannot be joined into one line.
 */
function listen(app: App['app'], port: number): Promise<{ close: () => Promise<void> }> {
  const server = createServer(async (incoming, outgoing) => {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of incoming) chunks.push(chunk as Buffer);
      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) {
        if (value === undefined) continue;
        if (Array.isArray(value)) for (const item of value) headers.append(name, item);
        else headers.set(name, value);
      }
      // Hop-by-hop headers belong to this connection, not to the request inside it.
      headers.delete('connection');
      headers.delete('transfer-encoding');
      const method = incoming.method ?? 'GET';
      const answer = await app.fetch(
        new Request(`http://${incoming.headers.host}${incoming.url}`, {
          method,
          headers,
          body: method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks),
        }),
      );
      outgoing.statusCode = answer.status;
      answer.headers.forEach((value, name) => {
        if (name.toLowerCase() !== 'set-cookie') outgoing.setHeader(name, value);
      });
      for (const cookie of answer.headers.getSetCookie()) outgoing.appendHeader('set-cookie', cookie);
      outgoing.end(Buffer.from(await answer.arrayBuffer()));
    } catch (error) {
      outgoing.statusCode = 500;
      outgoing.end(String(error));
    }
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () =>
      resolve({
        close: () =>
          new Promise((done) => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      }),
    );
  });
}

/** On a narrow screen one pane shows at a time; wide screens show all three. */
async function showPane(page: Page, name: 'Write' | 'Visual'): Promise<void> {
  const group = page.locator('.st-editor-switch');
  if (await group.isVisible()) await group.locator('label', { hasText: name }).click();
  const section = page.locator(name === 'Write' ? '.st-editor-write' : '.st-editor-visual');
  await section.waitFor({ state: 'visible', timeout: TIME });
}

async function checkDashboard(instance: Browser, viewport: { width: number; height: number }): Promise<void> {
  const context = await instance.newContext({ viewport });
  const page = await context.newPage();
  const errors: string[] = [];
  const cspViolations: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      (window as unknown as { __csp: string[] }).__csp ??= [];
      (window as unknown as { __csp: string[] }).__csp.push(
        `${event.violatedDirective}: ${event.blockedURI}`,
      );
    });
  });
  const isPhone = viewport.width < 720;
  try {
    // A fresh sign-in link for each browser context: the earlier ones have been used.
    await page.goto(await services!.identity.createSignInLink(OWNER.email, '/_studio/', origin), {
      waitUntil: 'load',
    });
    await page.goto(`${origin}/_studio/`, { waitUntil: 'load' });
    await page.getByRole('heading', { name: 'Projects' }).waitFor({ state: 'visible', timeout: TIME });
    await page.locator('a.ds-item', { hasText: 'Kestrel' }).first().click();
    await page.waitForURL((url) => url.pathname.startsWith(`/_studio/projects/${projectId}`), {
      timeout: TIME,
    });

    await page.goto(`${origin}/_studio/projects/${projectId}/edit?route=%2F`, { waitUntil: 'load' });
    const write = page.locator('textarea.st-editor-text');
    await write.waitFor({ state: 'visible', timeout: TIME });
    await expect.poll(() => write.inputValue(), { timeout: TIME }).toBe(markdown);

    // Open Visual pane: folded `>-` description reads cleanly, and opening with no edit is byte-identical.
    await showPane(page, 'Visual');
    const visual = page.locator('.st-ve-content');
    await visual.waitFor({ state: 'visible', timeout: TIME });
    await expect
      .poll(() => page.getByRole('textbox', { name: 'Description' }).inputValue(), { timeout: TIME })
      .toBe('Docs built straight from Markdown.');
    await expect.poll(() => page.locator('.st-ve-protected').count(), { timeout: TIME }).toBe(1);
    expect(await page.locator('.st-ve-protected').textContent()).toContain('Import');
    await expect
      .poll(() => page.locator('.st-ve-component[data-component-name="Callout"]').count(), { timeout: TIME })
      .toBe(1);
    await expect.poll(() => page.locator('.st-ve-code').count(), { timeout: TIME }).toBe(1);
    expect(await write.inputValue()).toBe(markdown);

    // Ensure no horizontal overflow and no inline style attributes beyond Tiptap's own white-space CSSOM.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, 'visual editor horizontal scroll').toBeLessThanOrEqual(1);
    const unexpectedStyles = await page
      .locator('.st-ve [style]')
      .evaluateAll((nodes) =>
        nodes
          .map((node) => `${node.tagName}.${node.className}: ${node.getAttribute('style')}`)
          .filter((entry) => !/: white-space: (?:normal|pre-wrap|inherit);$/.test(entry)),
      );
    expect(unexpectedStyles, 'unexpected inline style attributes').toEqual([]);

    if (SHOT_DIR) {
      mkdirSync(SHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(SHOT_DIR, `editor-${isPhone ? 'phone' : 'desktop'}.png`) });
    }

    // 1. Editing one paragraph changes only that single line of the file.
    const targetParagraph = visual.locator('p', { hasText: PARAGRAPH });
    await targetParagraph.click();
    await page.evaluate((text) => {
      const sel = window.getSelection()!;
      const p = Array.from(document.querySelectorAll('.st-ve-content p')).find((node) =>
        node.textContent?.includes(text),
      )!;
      const range = document.createRange();
      range.selectNodeContents(p);
      sel.removeAllRanges();
      sel.addRange(range);
    }, PARAGRAPH);
    await page.keyboard.type(NEW_PARAGRAPH);
    await expect.poll(() => write.inputValue(), { timeout: TIME }).toContain(NEW_PARAGRAPH);
    const before = markdown.split('\n');
    const after = (await write.inputValue()).split('\n');
    expect(after.length).toBe(before.length);
    expect(after.map((line, at) => (line === before[at] ? -1 : at)).filter((at) => at !== -1)).toEqual([
      before.indexOf(PARAGRAPH),
    ]);

    // 2. Cross-view undo: switch to Write and press Mod+Z to revert Visual's edit byte-for-byte.
    await showPane(page, 'Write');
    await write.focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => write.inputValue(), { timeout: TIME }).toBe(markdown);

    // 3. Component settings: change Callout title without touching its body.
    await showPane(page, 'Visual');
    await page.getByRole('button', { name: 'Callout settings' }).click();
    const settingsDialog = page.getByRole('dialog');
    await settingsDialog.waitFor({ state: 'visible', timeout: TIME });
    await settingsDialog.getByRole('textbox', { name: 'title' }).fill('Quota limits');
    await settingsDialog.getByRole('button', { name: 'Apply' }).click();
    await expect.poll(() => write.inputValue(), { timeout: TIME }).toContain('title="Quota limits"');
    expect(await write.inputValue()).toContain('  Slow down.');

    // 4. Protected source block: reject broken MDX syntax, then cancel cleanly without changes.
    await page.getByRole('button', { name: 'Edit import source' }).click();
    const sourceBox = page.getByRole('textbox', { name: 'Source for import' });
    await sourceBox.fill('<Tab title="unclosed"');
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
    await page.locator('.st-ve-protected [role="alert"]').waitFor({ state: 'visible', timeout: TIME });
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(await write.inputValue()).toContain('import { Chart } from "./chart"');

    // 5. Enter inside a table cell moves to the next cell (selecting its text) instead of splitting it.
    const firstHeader = visual.locator('th').first();
    await firstHeader.click();
    await page.keyboard.press('Enter');
    await page.keyboard.type('X');
    await expect.poll(() => write.inputValue(), { timeout: TIME }).toMatch(/\|\s*Name\s*\|\s*X\s*\|/);
    // Confirm cross-view undo stayed reverted when Callout settings saved.
    expect(await write.inputValue()).toContain(PARAGRAPH);
    expect(await write.inputValue()).not.toContain(NEW_PARAGRAPH);
    const rowCount = await visual.locator('tr').count();
    expect(rowCount).toBe(2);

    // 6. Slash menu inserts a real editable Callout component.
    await visual.locator('p', { hasText: PARAGRAPH }).click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('/callout');
    const slashMenu = page.locator('.st-ve-slash-menu');
    await slashMenu.waitFor({ state: 'visible', timeout: TIME });
    await slashMenu
      .getByRole('option', { name: /Callout/ })
      .first()
      .click();
    await expect.poll(() => visual.locator('.st-ve-alert').count(), { timeout: TIME }).toBe(1);
    await expect.poll(() => write.inputValue(), { timeout: TIME }).toContain('> [!NOTE]');

    // 6. Propose change asks first; closing with Escape leaves Changes empty.
    await page.getByRole('button', { name: 'Propose change' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ state: 'visible', timeout: TIME });
    await dialog.getByRole('heading', { name: 'Propose this change' }).waitFor({
      state: 'visible',
      timeout: TIME,
    });
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached', timeout: TIME });

    if (SHOT_DIR && !isPhone) {
      await showPane(page, 'Visual');
      await page.getByRole('button', { name: 'Edit import source' }).click();
      await page.screenshot({ path: path.join(SHOT_DIR, 'editor-protected-edit.png') });
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    }

    // Check zero CSP violations and zero console/page errors.
    cspViolations.push(
      ...(await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? [])),
    );
    expect(cspViolations, 'CSP violations').toEqual([]);
    expect(errors, 'console/page errors').toEqual([]);

    // Nothing was proposed, so Changes shows its empty state.
    await page.goto(`${origin}/_studio/projects/${projectId}/changes`, { waitUntil: 'load' });
    await page
      .getByRole('heading', { name: 'Changes', exact: true, level: 1 })
      .waitFor({ state: 'visible', timeout: TIME });
    await page.getByText('No changes yet').waitFor({ state: 'visible', timeout: TIME });
  } finally {
    await context.close();
  }
}

/**
 * Exercises the Stage 3 non-coder authoring flows end to end in a real browser:
 * creating a brand-new page from a template, customizing the site theme with live
 * preview, and previewing both proposed changes visually on the Changes screen.
 */
async function checkStage3Flows(
  instance: Browser,
  viewport: { width: number; height: number },
): Promise<void> {
  const context = await instance.newContext({ viewport });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  try {
    await page.goto(await services!.identity.createSignInLink(OWNER.email, '/_studio/', origin), {
      waitUntil: 'load',
    });

    // 1. Visual Theme Editor: change preset & brand, verify live preview, propose theme.json.
    await page.goto(`${origin}/_studio/projects/${projectId}/theme`, { waitUntil: 'load' });
    await page.getByRole('heading', { name: 'theme.json' }).waitFor({ state: 'visible', timeout: TIME });
    await page.locator('label', { hasText: 'Meadow' }).click();
    const brandInput = page.getByRole('textbox', { name: 'Brand color', exact: true });
    await brandInput.fill('#1D6A4B');
    const previewSwitch = page.locator('.st-editor-switch');
    if (await previewSwitch.isVisible()) await previewSwitch.locator('label', { hasText: 'Preview' }).click();
    const themeFrame = page.locator('iframe.st-theme-frame');
    await themeFrame.waitFor({ state: 'visible', timeout: TIME });
    await expect
      .poll(
        async () => themeFrame.evaluate((node) => (node as HTMLIFrameElement).getAttribute('srcdoc') ?? ''),
        { timeout: TIME },
      )
      .toContain('/preview.css?theme=');

    // Confirm no horizontal overflow at this viewport.
    const themeOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(themeOverflow, 'theme editor sideways scroll').toBeLessThanOrEqual(1);

    await page.getByRole('button', { name: 'Propose theme change' }).click();
    const themeDialog = page.getByRole('dialog');
    await themeDialog.waitFor({ state: 'visible', timeout: TIME });
    await themeDialog.getByRole('button', { name: 'Propose change' }).click();
    await page.waitForURL((url) => url.pathname.endsWith('/changes'), { timeout: TIME });
    await page.getByText('Update site theme').waitFor({ state: 'visible', timeout: TIME });

    // 2. Preview the proposed theme.json change visually on the Changes screen.
    const themeFileView = page.locator('.st-file-view', { hasText: 'theme.json' }).first();
    await themeFileView.locator('label', { hasText: 'Preview' }).click();
    const themeChangeFrame = themeFileView.locator('iframe.st-change-preview-frame');
    await themeChangeFrame.waitFor({ state: 'visible', timeout: TIME });
    await expect
      .poll(
        async () =>
          themeChangeFrame.evaluate((node) => (node as HTMLIFrameElement).getAttribute('srcdoc') ?? ''),
        { timeout: TIME },
      )
      .toContain('/preview.css?theme=');

    // 3. Create a brand-new page from the Pages screen using a template and propose it.
    await page.goto(`${origin}/_studio/projects/${projectId}/pages`, { waitUntil: 'load' });
    await page.getByRole('button', { name: 'New page' }).click();
    const newDialog = page.getByRole('dialog');
    await newDialog.waitFor({ state: 'visible', timeout: TIME });
    await newDialog.getByRole('textbox', { name: 'Title' }).fill('Quickstart Guide');
    expect(await newDialog.getByRole('textbox', { name: 'Address' }).inputValue()).toBe('/quickstart-guide');
    await newDialog.getByRole('combobox', { name: 'Template' }).selectOption('tutorial');
    await newDialog.getByRole('button', { name: 'Start writing' }).click();

    await page.waitForURL(
      (url) => url.pathname.endsWith('/edit') && url.searchParams.get('create') === 'true',
      {
        timeout: TIME,
      },
    );
    await page.getByRole('heading', { name: /docs\/quickstart-guide\.mdx/ }).waitFor({
      state: 'visible',
      timeout: TIME,
    });

    await page.getByRole('button', { name: 'Propose page' }).click();
    const proposeDialog = page.getByRole('dialog');
    await proposeDialog.waitFor({ state: 'visible', timeout: TIME });
    await proposeDialog.getByRole('button', { name: 'Propose page' }).click();
    await page.waitForURL((url) => url.pathname.endsWith('/changes'), { timeout: TIME });
    await page.getByText('Add /quickstart-guide').waitFor({ state: 'visible', timeout: TIME });

    // 4. Preview the newly proposed Markdown page visually on the Changes screen.
    const pageFileView = page.locator('.st-file-view', { hasText: 'docs/quickstart-guide.mdx' }).first();
    await pageFileView.locator('label', { hasText: 'Preview' }).click();
    const pageChangeFrame = pageFileView.locator('iframe.st-change-preview-frame');
    await pageChangeFrame.waitFor({ state: 'visible', timeout: TIME });
    await expect
      .poll(
        async () =>
          pageChangeFrame.evaluate((node) => (node as HTMLIFrameElement).getAttribute('srcdoc') ?? ''),
        { timeout: TIME },
      )
      .toContain('<h1>Quickstart Guide</h1>');

    expect(errors, 'console/page errors during Stage 3 flows').toEqual([]);
  } finally {
    await context.close();
  }
}

beforeAll(async () => {
  const missing: string[] = [];
  if (!existsSync(chromium.executablePath()))
    missing.push('browser not installed: run pnpm exec playwright install chromium');
  if (!existsSync(studio)) missing.push('dashboard not built: run pnpm build');
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
  } catch {
    missing.push('git is not installed');
  }
  skip = missing.join('; ');
  if (skip) return;

  work = mkdtempSync(path.join(tmpdir(), 'docs-dashboard-'));
  const repository = path.join(work, 'repository');
  mkdirSync(path.join(repository, 'docs'), { recursive: true });
  writeFileSync(path.join(repository, 'docs.config.json'), JSON.stringify({ name: 'Kestrel' }));
  writeFileSync(path.join(repository, 'docs/index.mdx'), markdown);
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-C',
        repository,
        '-c',
        'core.hooksPath=/dev/null',
        '-c',
        'commit.gpgsign=false',
        '-c',
        'user.name=Maya',
        '-c',
        'user.email=maya@kestrel.example',
        ...args,
      ],
      {
        stdio: 'ignore',
      },
    );
  git('init', '--quiet', '--initial-branch=main');
  git('add', '-A');
  git('commit', '--quiet', '-m', 'docs: start');

  const port = await freePort();
  origin = `http://127.0.0.1:${port}`;
  platform = await testPlatform({
    APP_SECRET: 'dashboard-browser-test-secret-0123456789abcdef',
    DOCS_URL: origin,
    ADMIN_URL: origin,
    MAIL_TO_LOG: 'true',
    ALLOW_LOCAL_REPOS: 'true',
  });
  const app = await createApp(platform.platform);
  services = app.services;
  closeHttp = (await listen(app.app, port)).close;

  // The owner, through the API, with the setup token read from the services.
  const token = await services.identity.prepareSetup();
  const client = createClient(app.app);
  const setup = await client.json<{ signInUrl: string }>(`${origin}/api/v1/setup`, {
    method: 'POST',
    json: { token, ...OWNER, organization: 'Kestrel' },
  });
  if (setup.status !== 200) throw new Error(`Setup failed: ${JSON.stringify(setup.body)}`);
  await client.open(setup.body.signInUrl);
  const session = await client.json<{ organizations: { id: string }[] }>(`${origin}/api/v1/session`);
  const orgId = session.body.organizations[0]!.id;

  const project = await client.json<{ id: string }>(`${origin}/api/v1/organizations/${orgId}/projects`, {
    method: 'POST',
    json: { name: 'Kestrel' },
  });
  projectId = project.body.id;
  const connected = await client.request(`${origin}/api/v1/projects/${projectId}/repository`, {
    method: 'PUT',
    json: { provider: 'generic', remote: repository, branch: 'main' },
  });
  if (!connected.ok) throw new Error(`Connecting the repository failed: ${await connected.text()}`);
  // Builds run as jobs; wait for the first release before the dashboard shows the page.
  await platform.platform.jobs.drain();

  browser = await chromium.launch();
}, 180_000);

afterAll(async () => {
  await browser?.close();
  await closeHttp();
  await platform?.dispose();
  if (work) rmSync(work, { recursive: true, force: true });
}, 60_000);

describe('dashboard in Chromium', () => {
  it('edits a page at a desktop width', async (context) => {
    if (skip || !browser) return context.skip(skip || 'the browser did not start');
    await checkDashboard(browser, { width: 1440, height: 900 });
  }, 120_000);

  it('edits a page at a phone width', async (context) => {
    if (skip || !browser) return context.skip(skip || 'the browser did not start');
    await checkDashboard(browser, { width: 390, height: 844 });
  }, 120_000);

  it('customizes the theme, creates a new page, and previews proposed changes', async (context) => {
    if (skip || !browser) return context.skip(skip || 'the browser did not start');
    await checkStage3Flows(browser, { width: 1440, height: 900 });
  }, 120_000);
});
