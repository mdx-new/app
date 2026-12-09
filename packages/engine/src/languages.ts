/** The languages a site is written in, worked out from the settings. */
import type { Config } from '@mdxnew/content-model';

export interface Language {
  /** Folder name of its pages, and the first part of their addresses. */
  id: string;
  label: string;
  /** BCP 47 tag for <html lang> and hreflang. */
  code: string;
  /** The first language, served at the root. */
  default: boolean;
}

/**
 * The languages of a project. A site that lists none has one language, named by
 * `language`, so everything stays where it was before languages existed.
 */
export function languagesOf(config: Config): Language[] {
  if (!config.languages.length)
    return [{ id: config.language, label: config.language, code: config.language, default: true }];
  return config.languages.map((entry, index) => ({
    id: entry.id,
    label: entry.label ?? entry.id,
    // The default pages keep the site's own language tag unless the entry gives one.
    code: entry.language ?? (index === 0 ? config.language : entry.id),
    default: index === 0,
  }));
}
