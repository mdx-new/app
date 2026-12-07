/** Heading anchors, made the same way GitHub makes them so existing links keep working. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '')
    .replace(/ /g, '-');
}

/** Gives repeated headings on one page distinct anchors: "setup", "setup-1", … */
export function createSlugger(): (text: string, custom?: string) => string {
  const used = new Set<string>();
  return (text, custom) => {
    const base = custom ?? (slugify(text) || 'section');
    let slug = base;
    for (let n = 1; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    return slug;
  };
}
