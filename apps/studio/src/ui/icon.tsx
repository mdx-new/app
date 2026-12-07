import { ICONS } from '@mdxnew/theme/icons';

/** One of the design system's icons. Decorative: the text beside it carries the meaning. */
export function Icon({ name, small }: { name: string; small?: boolean }) {
  return (
    <svg
      className={small ? 'ds-icon ds-icon--sm' : 'ds-icon'}
      viewBox="0 0 16 16"
      aria-hidden="true"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: fixed drawings that ship with the design system
      dangerouslySetInnerHTML={{ __html: ICONS[name] ?? '' }}
    />
  );
}
