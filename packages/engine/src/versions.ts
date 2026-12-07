/**
 * Versions are written once (architecture/04-content-architecture.md §5): one main
 * tree for the newest version, plus small overlays holding only what differs in an
 * older one.
 */
import { type Root, resolveBlocks } from '@mdxnew/content-model';
import type { Discovered, Layer } from './files.ts';

export interface Version {
  id: string;
  label: string;
  status?: string;
  archived?: boolean;
}

export const SINGLE_VERSION: Version = { id: 'latest', label: 'Latest' };

/** `versions` is newest first, as written in the settings. */
export function layerFor(discovered: Discovered, versions: Version[], index: number): Layer {
  const pages = new Map(discovered.main.pages);
  const metas = new Map(discovered.main.metas);
  // Apply overlays from the second newest down to the requested one, so the closest wins.
  for (let i = 1; i <= index; i++) {
    const overlay = discovered.overlays.get(versions[i]!.id);
    for (const [key, page] of overlay?.pages ?? []) pages.set(key, page);
    for (const [key, meta] of overlay?.metas ?? []) metas.set(key, meta);
  }
  return { pages, metas };
}

/** `since` is the first version that has something; `until` is the last one that does. */
export function inRange(versions: Version[], id: string, since?: string, until?: string): boolean {
  const position = (version: string) => versions.findIndex((v) => v.id === version);
  const current = position(id);
  // Smaller positions are newer.
  if (since !== undefined && position(since) >= 0 && current > position(since)) return false;
  if (until !== undefined && position(until) >= 0 && current < position(until)) return false;
  return true;
}

/** Removes <Version> blocks that do not belong to this version and unwraps the rest. */
export function filterVersion(tree: Root, versions: Version[], id: string): Root {
  return resolveBlocks(tree, 'Version', ({ props }) =>
    inRange(versions, id, props.since as string | undefined, props.until as string | undefined),
  );
}
