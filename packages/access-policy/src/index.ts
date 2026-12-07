/**
 * The access rules, as pure functions with no database and no network, so every
 * combination can be tested. See architecture/08-permissions-and-security.md.
 *
 * Two separate ideas:
 *  - a MEMBER has a role in an organization and works on the docs;
 *  - a READER belongs to audiences and may read restricted pages.
 */

/** Weakest first. Each role can do everything the ones before it can. */
export const ROLES = ['viewer', 'editor', 'reviewer', 'admin', 'owner'] as const;
export type Role = (typeof ROLES)[number];

export function roleAtLeast(role: Role | null | undefined, minimum: Role): boolean {
  return role != null && ROLES.indexOf(role) >= ROLES.indexOf(minimum);
}

/** Someone may only hand out or take away roles no stronger than their own. */
export function canAssignRole(actor: Role, current: Role | null, next: Role | null): boolean {
  if (!roleAtLeast(actor, 'admin')) return false;
  const reaches = (role: Role | null) => role === null || roleAtLeast(actor, role);
  return reaches(current) && reaches(next);
}

/**
 * Who a page or block is for. An empty list means everyone (public).
 * A non-empty list means "any one of these audiences may read it".
 */
export type AudienceList = readonly string[];

export interface Reader {
  /** Members of the project read everything. */
  all: boolean;
  audiences: readonly string[];
}

export const PUBLIC_READER: Reader = { all: false, audiences: [] };

export function canRead(label: AudienceList, reader: Reader): boolean {
  if (label.length === 0 || reader.all) return true;
  return label.some((audience) => reader.audiences.includes(audience));
}

/**
 * Combines a folder's audience with a page's own. A child may only narrow access:
 * naming an audience the parent does not allow is an error, never a silent widening.
 */
export function narrowAudience(
  parent: AudienceList,
  child: AudienceList | undefined,
): { ok: true; value: string[] } | { ok: false; extra: string[] } {
  if (child === undefined || child.length === 0) return { ok: true, value: [...parent] };
  if (parent.length === 0) return { ok: true, value: unique(child) };
  const extra = child.filter((audience) => !parent.includes(audience));
  return extra.length > 0 ? { ok: false, extra: unique(extra) } : { ok: true, value: unique(child) };
}

/** A stable name for a set of audiences, used to group search indexes and page variants. */
export function accessLabel(audiences: AudienceList): string {
  return audiences.length === 0 ? 'public' : unique(audiences).join('+');
}

export function parseAccessLabel(label: string): string[] {
  return label === 'public' ? [] : label.split('+');
}

function unique(list: AudienceList): string[] {
  return [...new Set(list)].sort();
}
