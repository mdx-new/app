import { type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, useId } from 'react';

interface Common {
  label: string;
  hint?: ReactNode;
  /** What is wrong and how to fix it, shown next to the field. */
  error?: string;
  /** Keeps the label for screen readers but hides it, when the control is obvious in place. */
  hideLabel?: boolean;
}

function Wrapper({
  id,
  label,
  hint,
  error,
  hideLabel,
  children,
}: Common & { id: string; children: ReactNode }) {
  return (
    <div className="ds-field">
      <label htmlFor={id} className={hideLabel ? 'ds-sr-only' : undefined}>
        {label}
      </label>
      {children}
      {hint && (
        <p className="ds-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error && (
        <p className="ds-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Connects the hint and the error to the control, so screen readers announce them. */
const described = (id: string, { hint, error }: Common) =>
  [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;

export function TextField({
  label,
  hint,
  error,
  hideLabel,
  ...rest
}: Common & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <Wrapper id={id} label={label} hint={hint} error={error} hideLabel={hideLabel}>
      <input
        id={id}
        className="ds-input"
        aria-invalid={error ? true : undefined}
        aria-describedby={described(id, { label, hint, error })}
        {...rest}
      />
    </Wrapper>
  );
}

export function SelectField({
  label,
  hint,
  error,
  hideLabel,
  children,
  ...rest
}: Common & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <Wrapper id={id} label={label} hint={hint} error={error} hideLabel={hideLabel}>
      <select
        id={id}
        className="ds-select"
        aria-describedby={described(id, { label, hint, error })}
        {...rest}
      >
        {children}
      </select>
    </Wrapper>
  );
}
