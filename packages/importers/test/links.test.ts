/** Internal links of an imported MkDocs page, rewritten to the addresses MDX.new serves. */
import { describe, expect, it } from 'vitest';
import { anchorMap, type LinkFixer, rewriteLinks, routeOf } from '../src/links.ts';

const PAGES = ['async.md', 'advanced/transports.md', 'guide/foo.md', 'guide/index.md'];

interface Recorded {
  from: string;
  target: string;
}

interface Rename extends Recorded {
  before: string;
  after: string;
}

function setup(options: { pages?: string[]; files?: string[] } = {}): {
  fixer: LinkFixer;
  missing: Recorded[];
  renames: Rename[];
} {
  const missing: Recorded[] = [];
  const renames: Rename[] = [];
  const fixer: LinkFixer = {
    pages: new Set(options.pages ?? PAGES),
    files: new Set(options.files ?? []),
    route: routeOf,
    missing: (from, target) => missing.push({ from, target }),
    renamed: (from, target, before, after) => renames.push({ from, target, before, after }),
  };
  return { fixer, missing, renames };
}

function rewrite(
  text: string,
  file: string,
  options: { pages?: string[]; files?: string[]; anchors?: Record<string, Record<string, string>> } = {},
): { text: string; missing: Recorded[]; renames: Rename[] } {
  const { fixer, missing, renames } = setup(options);
  const anchors = new Map(
    Object.entries(options.anchors ?? {}).map(([page, ids]) => [page, new Map(Object.entries(ids))]),
  );
  return { text: rewriteLinks(text, file, fixer, anchors), missing, renames };
}

describe('routeOf', () => {
  it('serves index.md at the root and every other page at its folder', () => {
    expect(routeOf('index.md')).toBe('/');
    expect(routeOf('a/index.md')).toBe('/a/');
    expect(routeOf('a/b.md')).toBe('/a/b/');
  });
});

describe('anchorMap', () => {
  it('maps an ordinary heading to itself', () => {
    const ids = anchorMap('## Getting Started');
    expect(ids.get('getting-started')).toBe('getting-started');
  });

  it('translates an accented heading from the Python id to ours', () => {
    const ids = anchorMap('## Café au lait');
    expect(ids.get('cafe-au-lait')).toBe('café-au-lait');
  });

  it('numbers repeated headings the Python way and our way', () => {
    const ids = anchorMap(['## Setup', '## Setup'].join('\n'));
    expect(ids.get('setup')).toBe('setup');
    expect(ids.get('setup_1')).toBe('setup-1');
  });

  it('maps an explicit heading id to the id we will make', () => {
    const ids = anchorMap('## Install { #custom }');
    expect(ids.get('install')).toBe('install');
    expect(ids.get('custom')).toBe('install');
  });

  it('keeps explicit heading ids when keepExplicitIds is enabled', () => {
    const ids = anchorMap('### Country flag <small>optional</small> { #country-flag }', {
      keepExplicitIds: true,
    });
    expect(ids.get('country-flag')).toBe('country-flag');
  });

  it('ignores a heading-looking line inside a code fence', () => {
    const ids = anchorMap(['```md', '## Not a heading', '```', '## Real heading'].join('\n'));
    expect(ids.has('not-a-heading')).toBe(false);
    expect(ids.get('real-heading')).toBe('real-heading');
  });
});

describe('rewriteLinks', () => {
  it('resolves a page link against the page address, not its folder', () => {
    const { text, missing } = rewrite('[transports](../advanced/transports#x)', 'async.md');
    expect(text).toBe('[transports](/advanced/transports/#x)');
    expect(missing).toEqual([]);
  });

  it('resolves a .md page link from a nested page', () => {
    const { text, missing } = rewrite('[transports](../advanced/transports.md#x)', 'async.md');
    expect(text).toBe('[transports](/advanced/transports/#x)');
    expect(missing).toEqual([]);
  });

  it('resolves foo.md from a page served at /guide/', () => {
    const { text } = rewrite('[foo](foo.md)', 'guide/index.md');
    expect(text).toBe('[foo](/guide/foo/)');
  });

  it('points an asset link at its real address', () => {
    const { text, missing } = rewrite('![logo](../images/x.png)', 'async.md', { files: ['images/x.png'] });
    expect(text).toBe('![logo](/images/x.png)');
    expect(missing).toEqual([]);
  });

  it('keeps a query string on an asset link', () => {
    const { text } = rewrite('[icon](../images/x.png?v=2)', 'async.md', { files: ['images/x.png'] });
    expect(text).toBe('[icon](/images/x.png?v=2)');
  });

  it('keeps a query string on a page link', () => {
    const { text } = rewrite('[transports](../advanced/transports/?q=1#asgitransport)', 'async.md');
    expect(text).toBe('[transports](/advanced/transports/?q=1#asgitransport)');
  });

  it('renames an anchor and reports the rename', () => {
    const { text, renames } = rewrite('[cafe](../advanced/transports.md#cafe-au-lait)', 'async.md', {
      anchors: { 'advanced/transports.md': { 'cafe-au-lait': 'café-au-lait' } },
    });
    expect(text).toBe('[cafe](/advanced/transports/#café-au-lait)');
    expect(renames).toEqual([
      { from: 'async.md', target: 'advanced/transports.md', before: 'cafe-au-lait', after: 'café-au-lait' },
    ]);
  });

  it('keeps a fragment that did not need renaming', () => {
    const { text } = rewrite('[install](../advanced/transports.md#install)', 'async.md');
    expect(text).toBe('[install](/advanced/transports/#install)');
  });

  it('remaps an anchor on the same page', () => {
    const { text, renames } = rewrite('[setup](#setup_1)', 'async.md', {
      anchors: { 'async.md': { setup_1: 'setup-1' } },
    });
    expect(text).toBe('[setup](#setup-1)');
    expect(renames).toEqual([{ from: 'async.md', target: 'async.md', before: 'setup_1', after: 'setup-1' }]);
  });

  it('reports an anchor that does not exist on the target page', () => {
    const { fixer } = setup();
    const unknown: { from: string; target: string; fragment: string }[] = [];
    fixer.unknownAnchor = (from, target, fragment) => unknown.push({ from, target, fragment });
    const anchors = new Map([
      [
        'advanced/transports.md',
        new Map([
          ['install', 'install'],
          ['cafe-au-lait', 'café-au-lait'],
        ]),
      ],
    ]);
    const text = rewriteLinks(
      [
        '[key](../advanced/transports.md#install)',
        '[value](../advanced/transports.md#café-au-lait)',
        '[missing](../advanced/transports.md#installing-for-development)',
      ].join(' '),
      'async.md',
      fixer,
      anchors,
    );
    expect(text).toBe(
      [
        '[key](/advanced/transports/#install)',
        '[value](/advanced/transports/#café-au-lait)',
        '[missing](/advanced/transports/#installing-for-development)',
      ].join(' '),
    );
    expect(unknown).toEqual([
      { from: 'async.md', target: 'advanced/transports.md', fragment: 'installing-for-development' },
    ]);
  });

  it('reports two pages that share a route', () => {
    const { fixer } = setup({ pages: ['foo.md', 'foo/index.md'] });
    const collisions: { route: string; first: string; second: string }[] = [];
    fixer.routeCollision = (route, first, second) => collisions.push({ route, first, second });
    const text = rewriteLinks('[x](foo/)', 'bar.md', fixer, new Map());
    expect(text).toBe('[x](/foo/)');
    expect(collisions).toEqual([{ route: '/foo/', first: 'foo.md', second: 'foo/index.md' }]);
  });

  it('reports a page that was not imported and leaves the link alone', () => {
    const { text, missing } = rewrite('[gone](../nowhere/page.md)', 'async.md');
    expect(text).toBe('[gone](../nowhere/page.md)');
    expect(missing).toEqual([{ from: 'async.md', target: '../nowhere/page.md' }]);
  });

  it('leaves links inside code fences and code spans alone', () => {
    const source = [
      '```md',
      '[fenced](../advanced/transports.md)',
      '```',
      'Here `[inline](../advanced/transports.md)` stays.',
    ].join('\n');
    const { text, missing } = rewrite(source, 'async.md');
    expect(text).toBe(source);
    expect(missing).toEqual([]);
  });

  it('leaves external links untouched', () => {
    const source =
      '[site](https://example.com/x) [mail](mailto:a@example.com) [cdn](//cdn.example.com/x.png)';
    const { text, missing } = rewrite(source, 'async.md');
    expect(text).toBe(source);
    expect(missing).toEqual([]);
  });

  it('rewrites a reference-style link definition', () => {
    const { text } = rewrite('[transports]: ../advanced/transports.md', 'async.md');
    expect(text).toBe('[transports]: /advanced/transports/');
  });

  it('leaves a footnote definition alone', () => {
    const { text, missing } = rewrite('[^1]: Install it first.', 'async.md');
    expect(text).toBe('[^1]: Install it first.');
    expect(missing).toEqual([]);
  });

  it('rewrites a reference-style definition inside a blockquote', () => {
    const { text } = rewrite('> [instant]: ../advanced/transports.md#x', 'async.md');
    expect(text).toBe('> [instant]: /advanced/transports/#x');
  });

  it('removes a javascript: link and says so', () => {
    const unsafe: string[] = [];
    const { fixer } = setup();
    fixer.unsafe = (from, target) => unsafe.push(`${from} ${target}`);
    const anchors = new Map();
    const text = rewriteLinks(
      ['[go](javascript:void(0))', '[demo]: javascript:void(1)', '<a href="javascript:void(2)">x</a>'].join(
        '\n',
      ),
      'async.md',
      fixer,
      anchors,
    );
    expect(text).toBe(['go', '', '<a>x</a>'].join('\n'));
    expect(unsafe).toHaveLength(3);
    expect(unsafe[0]).toBe('async.md javascript:void(0)');
  });

  it('keeps a link title', () => {
    const { text } = rewrite('[t](../advanced/transports.md "Docs")', 'async.md');
    expect(text).toBe('[t](/advanced/transports/ "Docs")');
  });
});

describe('shapes from real projects', () => {
  it('keeps a link whose label contains a code span', () => {
    const { text } = rewrite('[the `ASGITransport` docs](../advanced/transports#x)', 'async.md');
    expect(text).toBe('[the `ASGITransport` docs](/advanced/transports/#x)');
  });

  it('rewrites raw HTML links and images by the address a browser would use', () => {
    const source = '<img src="../../img/x.png"> <a href="../advanced/transports.md">t</a>';
    const { text, missing } = rewrite(source, 'guide/foo.md', { files: ['img/x.png'] });
    expect(text).toBe('<img src="/img/x.png"> <a href="/advanced/transports/">t</a>');
    expect(missing).toEqual([]);
  });

  it('reads a page link that has a slash after .md', () => {
    const { text } = rewrite('[d](../advanced/transports.md/#x)', 'async.md');
    expect(text).toBe('[d](/advanced/transports/#x)');
  });

  it('takes the file meaning when both could match', () => {
    // `../user-guide/configuration.md` from `about/` is the file `user-guide/...`, which is
    // what MkDocs means, even though the address `/about/user-guide/...` also exists.
    const { text } = rewrite('[c](../user-guide/configuration.md)', 'about/release-notes.md', {
      pages: ['user-guide/configuration.md', 'about/user-guide/configuration.md'],
    });
    expect(text).toBe('[c](/user-guide/configuration/)');
  });

  it('leaves a code fence inside a blockquote alone', () => {
    const source = ['> > ```django', '> > <script src="{{ path }}"></script>', '> > ```'].join('\n');
    expect(rewrite(source, 'async.md').text).toBe(source);
  });

  it('comments out a line whose link needs a template, and reports it', () => {
    const { fixer } = setup();
    const seen: string[] = [];
    fixer.templated = (_from, line) => seen.push(line);
    const out = rewriteLinks('<img src="{{ sponsor.img }}">', 'index.md', fixer, new Map());
    expect(out).toBe('<!-- template: <img src="{{ sponsor.img }}"> -->');
    expect(seen).toHaveLength(1);
  });

  it('comments out only the element that needs a template, keeping the text around it', () => {
    const { fixer } = setup();
    const seen: string[] = [];
    fixer.templated = (_from, element) => seen.push(element);
    const out = rewriteLinks('See <a href="{{ x }}">here</a> for details', 'index.md', fixer, new Map());
    expect(out).toBe('See <!-- template: <a href="{{ x }}">here</a> --> for details');
    expect(seen).toEqual(['<a href="{{ x }}">here</a>']);
  });

  it('comments out a void tag that needs a template by itself', () => {
    const out = rewrite('Before <img src="{{ y }}"> after', 'index.md').text;
    expect(out).toBe('Before <!-- template: <img src="{{ y }}"> --> after');
  });

  it('keeps the text after a templated tag whose closing tag is on another line', () => {
    const out = rewrite('<a href="{{ x }}">here', 'index.md').text;
    expect(out).toBe('<!-- template: <a href="{{ x }}"> -->here');
  });
});
