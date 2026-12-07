/** Reads the settings block at the top of a page and explains any mistake in it. */
import { closest, type Diagnostic, type FrontMatter, frontMatterSchema } from '@mdxnew/content-model';
import { parse as parseYaml } from 'yaml';

const BLOCK = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

export interface FrontMatterResult {
  data: FrontMatter;
  diagnostics: Diagnostic[];
}

export function readFrontMatter(source: string, file: string): FrontMatterResult {
  const match = BLOCK.exec(source);
  if (!match) return { data: {}, diagnostics: [] };
  const text = match[1] ?? '';

  let raw: unknown;
  try {
    raw = parseYaml(text, { maxAliasCount: 20 }) ?? {};
  } catch (error) {
    const line = (error as { linePos?: { line: number }[] }).linePos?.[0]?.line;
    return {
      data: {},
      diagnostics: [
        {
          severity: 'error',
          code: 'front-matter-syntax',
          file,
          line: (line ?? 1) + 1,
          message: `The front matter is not valid YAML: ${(error as Error).message.split('\n')[0]}`,
          hint: 'Put quotes around values that contain a colon.',
        },
      ],
    };
  }

  const parsed = frontMatterSchema.safeParse(raw);
  if (parsed.success) return { data: parsed.data, diagnostics: [] };

  const known = Object.keys(frontMatterSchema.shape);
  const lineOf = (key: string) => {
    const index = text.split('\n').findIndex((l) => l.startsWith(`${key}:`));
    return index === -1 ? 1 : index + 2;
  };
  const diagnostics = parsed.error.issues.flatMap((issue): Diagnostic[] => {
    if (issue.code === 'unrecognized_keys') {
      return issue.keys.map((key) => {
        const suggestion = closest(key, known);
        return {
          severity: 'error',
          code: 'front-matter-unknown-key',
          file,
          line: lineOf(key),
          message: `Unknown front matter key "${key}".`,
          hint: suggestion ? `Did you mean "${suggestion}"?` : `Allowed keys: ${known.join(', ')}.`,
        };
      });
    }
    const key = String(issue.path[0] ?? '');
    return [
      {
        severity: 'error',
        code: 'front-matter-value',
        file,
        line: lineOf(key),
        message: key ? `"${key}": ${issue.message}` : issue.message,
      },
    ];
  });
  return { data: {}, diagnostics };
}
