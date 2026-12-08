/**
 * The public file formats: docs.config.json, page front matter and _meta.json.
 * Unknown keys are errors, so a typo such as "audiance" can never silently make a
 * private page public.
 */
import { z } from 'zod';

const slugWord = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_.-]*$/i, 'Use letters, numbers, dots, dashes or underscores.');
const audienceName = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]*$/i, 'Use letters, numbers, dashes or underscores.');
const audienceList = z
  .union([audienceName, z.array(audienceName)])
  .transform((v) => (Array.isArray(v) ? v : [v]));

/** An address that is safe to put in a link: a web address or a path on this site. */
const href = z
  .string()
  .refine(
    (v) => /^(https?:\/\/|mailto:|\/|#|\.\.?\/)/.test(v),
    'Use a web address or a path starting with /.',
  );

const link = z.strictObject({ label: z.string().min(1), href, icon: z.string().optional() });

const version = z.strictObject({
  id: slugWord,
  label: z.string().min(1).optional(),
  status: z.string().optional(),
  archived: z.boolean().optional(),
});

const openapiSource = z.strictObject({
  spec: z.string().min(1),
  path: z
    .string()
    .regex(/^[a-z0-9][a-z0-9/_-]*$/i)
    .default('api'),
  title: z.string().optional(),
  audience: audienceList.optional(),
  /** Limit the reference to one version. Left out, every version has it. */
  version: slugWord.optional(),
});

export const configSchema = z.strictObject({
  $schema: z.string().optional(),
  name: z.string().min(1, 'Give the site a name.'),
  description: z.string().default(''),
  contentDir: z.string().default('docs'),
  /** The public address, used for canonical links, sitemaps and agent files. */
  url: z.url({ protocol: /^https?$/ }).optional(),
  /** Set when the site lives under a path, such as /docs. */
  basePath: z
    .string()
    .regex(/^\/([a-z0-9_-]+\/?)*$/i, 'Use a path such as /docs.')
    .default('/'),
  language: z.string().default('en'),
  versions: z.array(version).default([]),
  audiences: z.array(audienceName).max(8).default([]),
  access: z.strictObject({ default: audienceList.default([]) }).default({ default: [] }),
  navbar: z
    .strictObject({ links: z.array(link).default([]), primary: link.optional() })
    .default({ links: [] }),
  footer: z
    .strictObject({ text: z.string().optional(), links: z.array(link).default([]) })
    .default({ links: [] }),
  logo: z.strictObject({ light: z.string(), dark: z.string().optional() }).optional(),
  favicon: z.string().optional(),
  css: z.array(z.string()).default([]),
  js: z.array(z.string()).default([]),
  editUrl: z.string().optional(),
  openapi: z.array(openapiSource).default([]),
  analytics: z
    .strictObject({
      plausible: z.strictObject({ domain: z.string(), src: z.url().optional() }).optional(),
      ga4: z
        .strictObject({ id: z.string().regex(/^G-[A-Z0-9]+$/, 'A GA4 id looks like G-XXXXXXX.') })
        .optional(),
      posthog: z
        .strictObject({ key: z.string(), host: z.url().default('https://us.i.posthog.com') })
        .optional(),
      segment: z.strictObject({ key: z.string() }).optional(),
    })
    .default({}),
  /** Which reader-facing conveniences appear on pages. */
  agents: z
    .strictObject({
      copyPage: z.boolean().default(true),
      openIn: z.boolean().default(true),
      mcpUrl: z.url().optional(),
      skill: z.strictObject({ description: z.string() }).optional(),
    })
    .default({ copyPage: true, openIn: true }),
  assistant: z.boolean().default(false),
  plugins: z.array(z.string()).default([]),
  /** Whether code examples marked with "run" are run during the build. Off unless asked for. */
  code: z.strictObject({ run: z.boolean().default(false) }).default({ run: false }),
  security: z.strictObject({ contact: z.string().optional() }).default({}),
});
export type Config = z.output<typeof configSchema>;

const hexColour = z.string().regex(/^#[0-9a-f]{6}$/i, 'Use a colour like #0896D4.');

const accentSetting = z.strictObject({
  light: hexColour,
  dark: hexColour.optional(),
});

/** The few tokens a page may change in its front matter. */
export const pageThemeSchema = z.strictObject({
  accent: accentSetting.optional(),
  font: z.enum(['clear', 'editorial', 'geist', 'system', 'serif']).optional(),
  density: z.enum(['comfortable', 'compact']).optional(),
});
export type PageTheme = z.output<typeof pageThemeSchema>;

export const frontMatterSchema = z.strictObject({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  sidebarTitle: z.string().optional(),
  icon: z.string().optional(),
  tags: z.array(z.string()).optional(),
  audience: audienceList.optional(),
  since: z.coerce.string().optional(),
  until: z.coerce.string().optional(),
  deprecated: z.union([z.boolean(), z.coerce.string()]).optional(),
  search: z.boolean().optional(),
  hidden: z.boolean().optional(),
  layout: z.enum(['docs', 'wide', 'plain']).optional(),
  toc: z
    .union([z.boolean(), z.strictObject({ min: z.int().min(1).max(6), max: z.int().min(1).max(6) })])
    .optional(),
  pageType: z.enum(['tutorial', 'how-to', 'reference', 'explanation']).optional(),
  owner: z.string().optional(),
  sources: z.array(z.string()).optional(),
  /** `false` keeps this page's examples from being run, whatever the project setting says. */
  run: z.boolean().optional(),
  /** What a reader sees first on this page: the device's choice, light or dark. */
  appearance: z.enum(['system', 'light', 'dark']).optional(),
  /** A few look tokens for this page, on top of its folder and project. */
  theme: pageThemeSchema.optional(),
});
export type FrontMatter = z.output<typeof frontMatterSchema>;

export const metaSchema = z.strictObject({
  $schema: z.string().optional(),
  title: z.string().optional(),
  icon: z.string().optional(),
  /** File and folder names (without extension) in the order they should appear. */
  order: z.array(z.string()).optional(),
  /** Names to leave out of the sidebar. The pages still exist. */
  hidden: z.array(z.string()).optional(),
  /** Different sidebar labels for items in this folder. */
  labels: z.record(z.string(), z.string()).optional(),
  collapsed: z.boolean().optional(),
  audience: audienceList.optional(),
});
export type Meta = z.output<typeof metaSchema>;

const fontFile = z.string().regex(/\.(woff2|woff|ttf|otf)$/i, 'Use a .woff2, .woff, .ttf or .otf file.');

export const themeSchema = z.strictObject({
  $schema: z.string().optional(),
  preset: z.enum(['proof', 'graphite', 'meadow']).default('proof'),
  accent: accentSetting.optional(),
  /** A brand colour to build the whole light and dark scheme from. */
  brand: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  /** How warm the greys are, and how the page surface feels. */
  temperature: z.enum(['warm', 'neutral', 'cool']).optional(),
  surface: z.enum(['paper', 'flat', 'tinted']).optional(),
  /** "clear" (the default) is a highly legible sans; "editorial" is a serif for reading. */
  font: z.enum(['clear', 'editorial', 'geist', 'system', 'serif']).optional(),
  /** Your own font files, for body text, headings and code. */
  fonts: z
    .strictObject({ body: fontFile.optional(), heading: fontFile.optional(), mono: fontFile.optional() })
    .optional(),
  fontSize: z.int().min(14).max(19).optional(),
  headingWeight: z.int().min(400).max(700).optional(),
  radius: z.enum(['square', 'soft', 'round']).optional(),
  readingWidth: z.int().min(560).max(960).optional(),
  callouts: z.enum(['tinted', 'bar']).optional(),
  sidebar: z.boolean().optional(),
  toc: z.boolean().optional(),
  /** Spacing only: type sizes stay the same. */
  density: z.enum(['comfortable', 'compact']).optional(),
  /** Number the headings (1, 1.1) in the text and in "On this page". */
  numbering: z.boolean().optional(),
  appearance: z.enum(['system', 'light', 'dark']).optional(),
});
export type Theme = z.output<typeof themeSchema>;

/**
 * theme.json in a content folder. The same settings as the project's, but nothing has a
 * default: only the settings it names change, and everything else is inherited.
 */
export const themeOverrideSchema = z.strictObject({
  ...themeSchema.shape,
  preset: z.enum(['proof', 'graphite', 'meadow']).optional(),
});
export type ThemeOverride = z.output<typeof themeOverrideSchema>;
