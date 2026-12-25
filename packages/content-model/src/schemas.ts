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

/** One language of a site. The first listed language is the default, served at the root. */
const language = z.strictObject({
  id: slugWord,
  label: z.string().min(1).optional(),
  /** A BCP 47 tag for <html lang>, when it differs from the id ("pt-BR" for "pt"). */
  language: z.string().min(1).optional(),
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
  /** The language of the default pages, and of <html lang> for them. */
  language: z.string().default('en'),
  /**
   * More than one language. The first is the default and stays at the root; the others
   * live in a folder named by their id. Left out, the site has one language: `language`.
   */
  languages: z
    .array(language)
    .default([])
    .refine(
      (list) => new Set(list.map((entry) => entry.id)).size === list.length,
      'Each language needs its own id.',
    ),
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
  socialImage: z.string().optional(),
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
  /** Write /print.html: every public page in one document, for paper or a PDF. */
  print: z.boolean().default(false),
  /**
   * Read `$…$` and `$$…$$` as formulas (TeX), drawn during the build. Off unless asked for,
   * because an ordinary page may write prices such as $5 and $10.
   */
  math: z.boolean().default(false),
  plugins: z.array(z.string()).default([]),
  /** Whether code examples marked with "run" are run during the build. Off unless asked for. */
  code: z.strictObject({ run: z.boolean().default(false) }).default({ run: false }),
  security: z.strictObject({ contact: z.string().optional() }).default({}),
});
export type Config = z.output<typeof configSchema>;

const hexColour = z.string().regex(/^#[0-9a-f]{6}$/i, 'Use a color like #0896D4.');

const accentSetting = z.strictObject({
  light: hexColour,
  dark: hexColour.optional(),
});

/** The few tokens a page may change in its front matter. */
export const pageThemeSchema = z.strictObject({
  accent: accentSetting.optional(),
  font: z.enum(['clear', 'editorial', 'geist', 'system', 'serif', 'mono']).optional(),
  density: z.enum(['compact', 'comfortable', 'airy']).optional(),
});
export type PageTheme = z.output<typeof pageThemeSchema>;

/**
 * A person's claim that they read a page and it was right on a given day. A check cannot
 * be dated in the future, and the day must be a real calendar date.
 */
const check = z.strictObject({
  by: z.string().min(1, 'Name the person who checked the page.'),
  at: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-01.')
    .refine((value) => {
      const date = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    }, 'That date does not exist.')
    .refine(
      (value) => value <= new Date().toISOString().slice(0, 10),
      'A check cannot be dated in the future.',
    ),
});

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
  /** Who read this page and found it right, and on which day. */
  checked: check.optional(),
  /** `false` keeps this page's examples from being run, whatever the project setting says. */
  run: z.boolean().optional(),
  /** What a reader sees first on this page: the device's choice, light or dark. */
  appearance: z.enum(['system', 'light', 'dark']).optional(),
  /** A few look tokens for this page, on top of its folder and project. */
  theme: pageThemeSchema.optional(),
});
export type FrontMatter = z.output<typeof frontMatterSchema>;

/** One entry of a written-out sidebar: a page or folder by its path, or a titled section. */
export type NavEntry =
  | string
  | { title: string; page?: string; icon?: string; collapsed?: boolean; items?: NavEntry[] };

const navEntry: z.ZodType<NavEntry> = z.lazy(() =>
  z.union([
    z.string().min(1),
    z.strictObject({
      title: z.string().min(1),
      page: z.string().min(1).optional(),
      icon: z.string().optional(),
      collapsed: z.boolean().optional(),
      items: z.array(navEntry).optional(),
    }),
  ]),
);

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
  /**
   * The whole sidebar, written out. Only in the top folder's file. Sections can then group
   * pages from different folders, and a page that is not listed is left out of the sidebar.
   */
  nav: z.array(navEntry).optional(),
});
export type Meta = z.output<typeof metaSchema>;

const fontFile = z.string().regex(/\.(woff2|woff|ttf|otf)$/i, 'Use a .woff2, .woff, .ttf or .otf file.');
const fontFamilyName = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-zA-Z0-9 ,"'_-]+$/, 'Use font names separated by commas.');

export const themePaletteOverridesSchema = z.strictObject({
  bg: hexColour.optional(),
  bgInset: hexColour.optional(),
  surface: hexColour.optional(),
  text: hexColour.optional(),
  textMuted: hexColour.optional(),
  border: hexColour.optional(),
  ink: hexColour.optional(),
  accent: hexColour.optional(),
  codeBg: hexColour.optional(),
});
export type ThemePaletteOverrides = z.output<typeof themePaletteOverridesSchema>;

export const themeSchema = z.strictObject({
  $schema: z.string().optional(),
  preset: z.enum(['proof', 'minimal', 'graphite', 'meadow', 'editorial']).default('proof'),
  accent: accentSetting.optional(),
  /** A brand color to build the whole light and dark scheme from. */
  brand: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  /** How warm the greys are, and how the page surface feels. */
  temperature: z.enum(['warm', 'neutral', 'cool']).optional(),
  surface: z.enum(['paper', 'flat', 'tinted']).optional(),
  /** Fine-grained light and dark palette overrides for every major surface and text role. */
  colors: z
    .strictObject({
      light: themePaletteOverridesSchema.optional(),
      dark: themePaletteOverridesSchema.optional(),
    })
    .optional(),
  /** Built-in font voices. */
  font: z.enum(['clear', 'editorial', 'geist', 'system', 'serif', 'mono']).optional(),
  /** Any custom CSS font-family stack for body, headings, and code. */
  fontFamily: z
    .strictObject({
      body: fontFamilyName.optional(),
      heading: fontFamilyName.optional(),
      mono: fontFamilyName.optional(),
    })
    .optional(),
  /** Your own font files, for body text, headings and code. */
  fonts: z
    .strictObject({ body: fontFile.optional(), heading: fontFile.optional(), mono: fontFile.optional() })
    .optional(),
  fontSize: z.int().min(12).max(24).optional(),
  lineHeight: z.number().min(1.3).max(2.0).optional(),
  codeFontSize: z.int().min(11).max(20).optional(),
  headingWeight: z.int().min(300).max(900).optional(),
  radius: z.enum(['square', 'soft', 'round']).optional(),
  /** Exact corner radius in pixels (0-24), overriding the preset shape. */
  radiusPx: z.int().min(0).max(24).optional(),
  readingWidth: z.int().min(480).max(1400).optional(),
  /** Let page prose expand across the full available column width. */
  fullWidth: z.boolean().optional(),
  sidebarWidth: z.int().min(200).max(340).optional(),
  callouts: z.enum(['tinted', 'bar', 'outline']).optional(),
  sidebar: z.boolean().optional(),
  toc: z.boolean().optional(),
  /** Vertical rhythm and spacing. */
  density: z.enum(['compact', 'comfortable', 'airy']).optional(),
  /** Number the headings (1, 1.1) in the text and in "On this page". */
  numbering: z.boolean().optional(),
  appearance: z.enum(['system', 'light', 'dark']).optional(),
  /** Optional sanitized CSS appended to the site stylesheet. */
  customCss: z.string().max(8_000).optional(),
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
