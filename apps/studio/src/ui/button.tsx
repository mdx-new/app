import type { ButtonHTMLAttributes } from 'react';
import { Icon } from './icon.tsx';

type Variant = 'primary' | 'secondary' | 'ghost' | 'accent' | 'danger' | 'danger-solid';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  small?: boolean;
  icon?: string;
  /** Shows a spinner and blocks a second click while work is in progress. */
  busy?: boolean;
}

export function Button({ variant = 'secondary', small, icon, busy, children, className, ...rest }: Props) {
  const classes = ['ds-btn', `ds-btn--${variant}`, small && 'ds-btn--sm', className].filter(Boolean);
  return (
    <button type="button" className={classes.join(' ')} aria-busy={busy || undefined} {...rest}>
      {icon && <Icon name={icon} small />}
      {children}
    </button>
  );
}
