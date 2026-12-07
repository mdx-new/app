/** Loads the analytics tools named in docs.config.json. Nothing is loaded unless one is. */
import { config, loadScript } from './shared.ts';

declare global {
  interface Window {
    dataLayer?: unknown[];
    posthog?: unknown;
    analytics?: unknown[];
  }
}

export function setUpAnalytics(): void {
  const { plausible, ga4, posthog, segment } = config.analytics ?? {};
  const quietly = (loading: Promise<void>) => void loading.catch(() => {});

  if (plausible)
    quietly(
      loadScript(plausible.src ?? 'https://plausible.io/js/script.js', { 'data-domain': plausible.domain }),
    );

  if (ga4) {
    window.dataLayer = window.dataLayer ?? [];
    function gtag(..._args: unknown[]) {
      // Google's library expects the "arguments" object itself.
      // biome-ignore lint/complexity/noArguments: required by gtag.
      window.dataLayer!.push(arguments);
    }
    gtag('js', new Date());
    gtag('config', ga4.id);
    quietly(loadScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4.id)}`));
  }

  if (posthog) {
    window.posthog = Object.assign([], { _i: [[posthog.key, { api_host: posthog.host }]], __SV: 1 });
    const assets = posthog.host.replace('.i.posthog.com', '-assets.i.posthog.com');
    quietly(loadScript(`${assets.replace(/\/$/, '')}/static/array.js`));
  }

  if (segment) {
    window.analytics = window.analytics ?? [];
    window.analytics.push(['page']);
    quietly(
      loadScript(
        `https://cdn.segment.com/analytics.js/v1/${encodeURIComponent(segment.key)}/analytics.min.js`,
      ),
    );
  }
}
