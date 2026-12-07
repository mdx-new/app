import { type FormEvent, type ReactNode, useEffect, useId, useRef } from 'react';
import { Button } from './button.tsx';

interface Props {
  title: string;
  children: ReactNode;
  onClose(): void;
  /** The verb on the main button, such as "Delete project". */
  action: string;
  onAction(): void;
  danger?: boolean;
  busy?: boolean;
  disabled?: boolean;
  /** For results that only need to be read, such as a new token. */
  noCancel?: boolean;
  wide?: boolean;
}

/**
 * A native dialog: the browser keeps focus inside it, closes it with Escape and returns
 * focus afterwards. It is mounted only while open.
 */
export function Dialog({
  title,
  children,
  onClose,
  action,
  onAction,
  danger,
  busy,
  disabled,
  noCancel,
  wide,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onAction();
  };

  return (
    <dialog
      ref={ref}
      className={wide ? 'ds-dialog ds-dialog--wide' : 'ds-dialog'}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <form onSubmit={submit}>
        <div className="ds-dialog-head">
          <h2 id={id} className="st-dialog-title">
            {title}
          </h2>
        </div>
        <div className="ds-dialog-body ds-stack">{children}</div>
        <div className="ds-dialog-foot">
          {!noCancel && (
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          )}
          <Button type="submit" variant={danger ? 'danger-solid' : 'primary'} busy={busy} disabled={disabled}>
            {action}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
