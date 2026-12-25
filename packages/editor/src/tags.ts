/**
 * Reads and changes the opening tag of a component as text.
 *
 * A tag may hold things the editor does not understand, such as code in braces. So a tag is
 * never rebuilt from a list of settings: one setting is found and replaced in place, and
 * the rest of the tag stays as it was.
 */

export interface TagSetting {
  name: string;
  /** The value when it is plain text; true for a bare name; null when it is code. */
  value: string | true | null;
  from: number;
  to: number;
}

export interface OpeningTag {
  name: string;
  settings: TagSetting[];
  selfClosing: boolean;
  /** Offset just past the `>`. */
  end: number;
  /** Where a new setting would go. */
  insertAt: number;
}

/** The end of a `{…}` value, stepping over strings and nested braces, or -1. */
function closingBrace(text: string, at: number): number {
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '"' || ch === "'" || ch === '`') {
      for (i += 1; i < text.length && text[i] !== ch; i++) if (text[i] === '\\') i += 1;
    } else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

const ENTITIES: Record<string, string> = {
  '&quot;': '"',
  '&#39;': "'",
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
};
const decode = (text: string) => text.replace(/&(?:quot|#39|lt|gt|amp);/g, (found) => ENTITIES[found]!);

/** Reads the tag at the start of the text, or returns null when it is anything unusual. */
export function readOpeningTag(text: string): OpeningTag | null {
  const opening = /^<([A-Za-z][\w.:-]*)/.exec(text);
  if (!opening) return null;
  const settings: TagSetting[] = [];
  let at = opening[0].length;
  let insertAt = at;
  while (at < text.length) {
    const space = /^\s*/.exec(text.slice(at))![0].length;
    at += space;
    const close = /^(\/\s*)?>/.exec(text.slice(at));
    if (close) {
      return {
        name: opening[1]!,
        settings,
        selfClosing: Boolean(close[1]),
        end: at + close[0].length,
        insertAt,
      };
    }
    if (space === 0) return null;
    const from = at;
    if (text[at] === '{') {
      const end = closingBrace(text, at);
      if (end === -1) return null;
      settings.push({ name: '', value: null, from, to: end });
      at = end;
      insertAt = at;
      continue;
    }
    const name = /^[A-Za-z_$][\w$:.-]*/.exec(text.slice(at))?.[0];
    if (!name) return null;
    at += name.length;
    let value: TagSetting['value'] = true;
    if (text[at] === '=') {
      at += 1;
      const quote = text[at];
      if (quote === '"' || quote === "'") {
        const end = text.indexOf(quote, at + 1);
        if (end === -1) return null;
        value = decode(text.slice(at + 1, end));
        at = end + 1;
      } else if (quote === '{') {
        const end = closingBrace(text, at);
        if (end === -1) return null;
        value = null;
        at = end;
      } else return null;
    }
    settings.push({ name, value, from, to: at });
    insertAt = at;
  }
  return null;
}

const quoted = (value: string) =>
  `"${value
    .replace(/&(?=(?:quot|#39|lt|gt|amp);)/g, '&amp;')
    .replaceAll('"', '&quot;')
    .replace(/\s*\n\s*/g, ' ')}"`;

/**
 * The tag with one text setting changed, added, or (when the value is empty) removed.
 * Returns the tag unchanged when the setting holds code, which only the source view edits.
 */
export function setTagText(tag: string, name: string, value: string): string {
  const read = readOpeningTag(tag);
  if (!read) return tag;
  const found = read.settings.find((setting) => setting.name === name);
  if (found?.value === null) return tag;
  if (found) {
    if (value === '') return tag.slice(0, found.from).trimEnd() + tag.slice(found.to);
    return `${tag.slice(0, found.from)}${name}=${quoted(value)}${tag.slice(found.to)}`;
  }
  if (value === '') return tag;
  return `${tag.slice(0, read.insertAt)} ${name}=${quoted(value)}${tag.slice(read.insertAt)}`;
}

/** One text setting of a tag: its value, '' when absent, or null when it is code. */
export function tagText(tag: string, name: string): string | null {
  const found = readOpeningTag(tag)?.settings.find((setting) => setting.name === name);
  if (!found) return '';
  return found.value === true ? '' : found.value;
}

/** One boolean setting of a tag: true/false when plain, or null when it holds code. */
export function tagBool(tag: string, name: string): boolean | null {
  const found = readOpeningTag(tag)?.settings.find((setting) => setting.name === name);
  if (!found) return false;
  return found.value === true ? true : null;
}

/**
 * The tag with one boolean setting turned on (bare attribute name) or removed.
 * Returns the tag unchanged when the setting holds code or a string value.
 */
export function setTagBool(tag: string, name: string, value: boolean): string {
  const read = readOpeningTag(tag);
  if (!read) return tag;
  const found = read.settings.find((setting) => setting.name === name);
  if (found && found.value !== true) return tag;
  if (found) return value ? tag : tag.slice(0, found.from).trimEnd() + tag.slice(found.to);
  if (!value) return tag;
  return `${tag.slice(0, read.insertAt)} ${name}${tag.slice(read.insertAt)}`;
}
