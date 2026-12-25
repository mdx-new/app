/**
 * The promise the visual editor rests on: what nobody touched is never changed.
 *
 * A set of awkward pages is opened, edited in dozens of small ways and saved. `exercise.ts`
 * lists what is checked. `pages-*.test.ts` does the same with the pages in this repository, and
 * `pnpm roundtrip <folder>` with any others.
 */
import { describe, expect, it } from 'vitest';
import { exercise } from '../src/exercise.ts';

/** Each of these has broken an editor of this kind before, or nearly broke this one. */
const AWKWARD: Record<string, string> = {
  'windows line endings':
    '# A\r\n\r\nOne  \r\ntwo\\\r\nthree\r\n\r\n> q\r\n> r\r\n\r\n```js\r\nx\r\n\r\ny\r\n```\r\n',
  'no line ending at the end': '# A\n\n- b\n- c',
  'spaces everywhere': '\n\n  # A  \n\n\n   text   \n\n\n\n-   b  \n\n\n-   c  \n\n  \n',
  tabs: '-\ta\n\n\tb\n\n\t```\n\tcode\n\t```\n-\tc\n',
  'lazy lines': '> a\nb\n> c\n\n- d\ne\n  f\n',
  'deep nesting':
    '1. a\n   > b\n   > - c\n   >   ```\n   >   d\n   >\n   >   e\n   >   ```\n   > - f\n\n   g\n2. h\n',
  'headings of both kinds': 'One\n===\n\nTwo *a*\n---\n\n### Three ###\n\n#### Four {#four}\n',
  'emphasis of both kinds': '*a* _b_ **c** __d__ ***e*** **_f_** ~~g~~ ~h~ **i*j*k** `` l`m `` ` n `\n',
  'letters written as codes': '&amp; &lt; &#35; &#x1F600; &nbsp;| \\* \\_ \\\\ 😀 é e\u0301\n',
  addresses:
    'https://a.b/c_d_e <https://f.g> www.h.i me@j.k [l](m "n") [o](<p q>) [r][s] [t][] ![u](v)\n\n[s]: /w\n[t]: /x\n',
  'uneven table': '| a | b |\n|---|:-:|\n| c |\n| `d\\|e` | **f** |\n|| g |\n',
  components:
    '<Steps>\n<Step title="a">b</Step>\n  <Step title="c">\n    d\n\n    - e\n  </Step>\n</Steps>\n\n<Note>f **g**</Note>\n\n<Cards cols={2}>\n  <Card title="h" />\n</Cards>\n',
  'code and unknown components':
    'import A from "a"\nexport const b = 1\n\n<A b={b}>\n  text\n</A>\n\n{b}\n\nc {b} <A /> d\n',
  alerts: '> [!TIP]\n> a\n> b\n\n> [!NOTE]\n>\n> c\n>\n> - d\n\n> [!IMPORTANT]\n',
  notes: 'a[^1] b[^long]\n\n[^1]: c\n\n[^long]:\n    d\n\n    e\n',
  'rules and lists that touch': '- a\n\n* b\n\n***\n\n1. c\n\n1) d\n\n___\n',
  'nothing at all': '',
};

/** MDX has no `<https://…>` addresses, so that page is plain Markdown. */
const formatFor = (name: string) => (name === 'addresses' ? 'md' : 'mdx');

describe('round trip', () => {
  for (const [name, source] of Object.entries(AWKWARD)) {
    it(`survives ${name}`, () => {
      const report = exercise(source, formatFor(name), name, 40);
      expect(report.unreadable).toBeNull();
      expect(report.damage).toEqual([]);
    });
  }
});
