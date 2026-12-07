/** What a screen shows while loading, when something failed and when there is nothing yet. */
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Button } from './button.tsx';
import { Icon } from './icon.tsx';

export function Loading() {
  return (
    <div className="st-loading" role="status" aria-label="Loading">
      <div className="ds-skeleton st-skeleton-title" />
      <div className="ds-skeleton st-skeleton-line" />
      <div className="ds-skeleton st-skeleton-block" />
    </div>
  );
}

export function Empty({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="ds-empty">
      <h2>{title}</h2>
      <p>{children}</p>
      {actions && <div className="ds-row">{actions}</div>}
    </div>
  );
}

export function Callout({ tone, children }: { tone?: 'warning' | 'info' | 'danger'; children: ReactNode }) {
  return (
    <div className={tone ? `ds-callout ds-callout--${tone}` : 'ds-callout'}>
      <Icon name={tone === 'warning' || tone === 'danger' ? 'alert' : 'info'} />
      <div className="st-callout-body">{children}</div>
    </div>
  );
}

/** Runs `children` once the data is here, and handles the two other cases the same way everywhere. */
export function Loaded<T>({ query, children }: { query: UseQueryResult<T>; children(data: T): ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.error) {
    return (
      <Empty
        title="This could not be loaded"
        actions={<Button onClick={() => query.refetch()}>Try again</Button>}
      >
        {query.error.message}
      </Empty>
    );
  }
  return <Loading />;
}
