/**
 * The bundle: what a build hands to the server (architecture/04-content-architecture.md §8).
 * Files are named by the SHA-256 fingerprint of their contents; the manifest says which
 * is which and who may read it. The server checks it carefully before trusting it.
 */
import { z } from 'zod';

export const BUNDLE_FORMAT = 1;

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const audiences = z.array(z.string());

/** A path inside a site: no "..", no backslashes, never absolute on disk. */
const sitePath = z
  .string()
  .max(512)
  .refine(
    (v) => v.startsWith('/') && !v.includes('\\') && !v.split('/').some((p) => p === '..' || p === '.'),
    'Unsafe path',
  );

export interface NavItem {
  title: string;
  /** Absent for a folder without its own page. */
  route?: string;
  icon?: string;
  access: string[];
  hidden?: boolean;
  collapsed?: boolean;
  deprecated?: boolean;
  /** The HTTP method of an API operation, such as "get". */
  method?: string;
  children?: NavItem[];
}

export const navItemSchema: z.ZodType<NavItem> = z.lazy(() =>
  z.object({
    title: z.string(),
    route: sitePath.optional(),
    icon: z.string().optional(),
    access: audiences,
    hidden: z.boolean().optional(),
    collapsed: z.boolean().optional(),
    deprecated: z.boolean().optional(),
    method: z.string().max(10).optional(),
    children: z.array(navItemSchema).optional(),
  }),
);

const variant = z.object({ html: hash, md: hash });

const page = z.object({
  route: sitePath,
  /** Path of the source file inside the repository. */
  source: z.string(),
  version: z.string(),
  title: z.string(),
  description: z.string().default(''),
  /** Who may read the page at all. Empty means everyone. */
  access: audiences,
  /** Audiences used by restricted blocks inside the page. */
  blockAudiences: audiences.default([]),
  /** One rendering per combination of blockAudiences, keyed by an access label. */
  variants: z.record(z.string(), variant),
  provenance: z
    .object({ ai: z.number(), edited: z.number(), verified: z.number(), stale: z.number() })
    .optional(),
});
export type ManifestPage = z.infer<typeof page>;

const file = z.object({ path: sitePath, hash, type: z.string(), access: audiences });
export type ManifestFile = z.infer<typeof file>;

const searchPartition = z.object({
  version: z.string(),
  /** A reader needs one audience from every list to see this part. Empty means public. */
  requires: z.array(audiences.min(1)),
  /** The index files of this part (see @mdxnew/search), by name. "meta" lists the rest. */
  files: z.record(z.string(), hash),
});

export const manifestSchema = z.object({
  format: z.literal(BUNDLE_FORMAT),
  name: z.string(),
  description: z.string().default(''),
  basePath: z.string(),
  url: z.string().nullable(),
  commit: z.string(),
  branch: z.string(),
  builtAt: z.number(),
  audiences,
  /** True when any page, block or file is restricted: only the server may serve it. */
  restricted: z.boolean(),
  defaultVersion: z.string(),
  versions: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      status: z.string().optional(),
      archived: z.boolean().optional(),
    }),
  ),
  nav: z.record(z.string(), z.array(navItemSchema)),
  pages: z.array(page),
  files: z.array(file),
  redirects: z.array(z.object({ from: sitePath, to: z.string() })),
  search: z.array(searchPartition),
  /** The security policy the server sends with every page. */
  csp: z.string().default(''),
  features: z.object({ assistant: z.boolean() }).default({ assistant: false }),
  language: z.string().default('en'),
});
export type Manifest = z.infer<typeof manifestSchema>;

/** Every stored file a bundle refers to. */
export function manifestHashes(manifest: Manifest): string[] {
  const all = new Set<string>();
  for (const p of manifest.pages) {
    for (const v of Object.values(p.variants)) {
      all.add(v.html);
      all.add(v.md);
    }
  }
  for (const f of manifest.files) all.add(f.hash);
  for (const s of manifest.search) for (const file of Object.values(s.files)) all.add(file);
  return [...all];
}
