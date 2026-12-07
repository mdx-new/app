import { type ReactNode, useEffect } from 'react';

interface Props {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  narrow?: boolean;
  children: ReactNode;
}

/** The heading and spacing every screen shares. Also names the browser tab. */
export function Page({ title, description, actions, narrow, children }: Props) {
  useEffect(() => {
    document.title = `${title} · Dashboard`;
  }, [title]);

  return (
    <div className={narrow ? 'page page--narrow' : 'page'}>
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Panel({
  title,
  extra,
  flush,
  children,
}: {
  title: string;
  extra?: ReactNode;
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={flush ? 'ds-panel ds-panel--flush' : 'ds-panel'} aria-label={title}>
      <div className="ds-panel-head">
        <h2>{title}</h2>
        {extra && (
          <>
            <span className="ds-spacer" />
            {extra}
          </>
        )}
      </div>
      <div className="ds-panel-body">{children}</div>
    </section>
  );
}
