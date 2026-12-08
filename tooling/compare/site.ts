/**
 * Builds one neutral documentation site that every compared tool can read.
 *
 * The pages use only features all five tools support: headings, paragraphs,
 * fenced code, tables, internal links, images and an admonition. Admonitions
 * are spelled differently in each tool, so the caller passes the syntax.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const WORDS = 'event delivery signature retry endpoint webhook request response limit token'.split(' ');

/** A fixed sentence for a seed, so every tool gets exactly the same words. */
export function sentence(seed: number): string {
  return `${Array.from({ length: 14 }, (_, i) => WORDS[(seed * 7 + i * 3) % WORDS.length]).join(' ')}.`;
}

/** The page number and folder layout, shared by every tool. */
export const pageFile = (n: number, extension: string) =>
  `section-${Math.floor(n / 50)}/page-${n}.${extension}`;

export interface SiteOptions {
  pages: number;
  /** Many tools read a title from front matter; MkDocs needs `meta` for that. */
  frontmatter: boolean;
  /** File extension, `md` or `mdx`. */
  extension: 'md' | 'mdx';
  /** Lines put above every page, such as an import for a component. */
  prelude?: string;
  /** The admonition, in the tool's own syntax. */
  admonition: (text: string) => string;
}

/** The body of page `n`, the same for every tool apart from the syntax above. */
export function page(n: number, options: SiteOptions, atRoot = false): string {
  const extension = options.extension;
  const first = `${atRoot ? '' : '../'}section-0/page-0.${extension}`;
  const head = options.frontmatter ? `---\ntitle: Page ${n}\n---\n\n` : '';
  return `${head}${options.prelude ?? ''}# Page ${n}

${sentence(n)} ${sentence(n + 1)}

## Setup

${sentence(n + 2)}

\`\`\`ts
const result = await client.send({ id: ${n}, type: 'invoice.paid' });
\`\`\`

Read [the first page](${first}) before choosing an endpoint.

## Options

| Name | Meaning |
| --- | --- |
| \`limit\` | ${sentence(n + 3)} |
| \`retry\` | ${sentence(n + 4)} |

${options.admonition(sentence(n + 5))}

![Architecture diagram](/img/diagram.svg)
`;
}

/** A small valid SVG, so the image step costs the same for every tool. */
const DIAGRAM = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120" viewBox="0 0 240 120">
  <rect width="240" height="120" fill="#F6F7F8"/>
  <rect x="96" y="40" width="48" height="40" rx="6" fill="#0F172A"/>
  <text x="120" y="65" font-family="sans-serif" font-size="10" fill="#ffffff" text-anchor="middle">docs</text>
</svg>
`;

/**
 * Writes the pages under `contentDir` and the image under `publicDir`.
 * Returns the number of Markdown files written.
 */
export function generateSite(contentDir: string, publicDir: string, options: SiteOptions): number {
  // Clear first, so a shorter run never keeps pages from a longer one.
  rmSync(contentDir, { recursive: true, force: true });
  rmSync(path.join(publicDir, 'img'), { recursive: true, force: true });
  mkdirSync(path.join(publicDir, 'img'), { recursive: true });
  writeFileSync(path.join(publicDir, 'img/diagram.svg'), DIAGRAM);
  mkdirSync(contentDir, { recursive: true });
  writeFileSync(path.join(contentDir, `index.${options.extension}`), page(0, options, true));
  for (let n = 0; n < options.pages; n++) {
    const file = path.join(contentDir, pageFile(n, options.extension));
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, page(n, options));
  }
  return options.pages;
}
