/**
 * Progressive-enhancement "Try it" API playground for OpenAPI operation pages.
 * Runs only on pages with [data-api-try]; keeps published JS well under budget.
 */
import { all, copy } from './shared.ts';

interface TrySpec {
  method: string;
  url: string;
  auth?: boolean;
  body?: string;
}

function parseSpec(raw: string): TrySpec | null {
  try {
    const parsed = JSON.parse(raw) as Partial<TrySpec>;
    if (!parsed.method || !parsed.url) return null;
    return {
      method: String(parsed.method).toUpperCase(),
      url: String(parsed.url),
      auth: Boolean(parsed.auth),
      ...(typeof parsed.body === 'string' ? { body: parsed.body } : {}),
    };
  } catch {
    return null;
  }
}

function buildCurl(method: string, url: string, token: string, body: string): string {
  const parts = [`curl -X ${method} '${url.replace(/'/g, "'\\''")}'`];
  if (token) parts.push(`  -H 'Authorization: Bearer ${token.replace(/'/g, "'\\''")}'`);
  if (body && !['GET', 'HEAD'].includes(method)) {
    parts.push("  -H 'Content-Type: application/json'");
    parts.push(`  -d '${body.replace(/'/g, "'\\''")}'`);
  }
  return parts.join(' \\\n');
}

export function setUpPlayground(): void {
  for (const box of all<HTMLDetailsElement>('details[data-api-try]')) {
    const spec = parseSpec(box.dataset.apiTry ?? '');
    if (!spec) continue;
    const host = box.querySelector<HTMLElement>('.dx-try-body');
    if (!host) continue;

    // Extract {param} placeholders from the URL template
    const placeholders = [...new Set([...spec.url.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!))];
    const hasBody = !['GET', 'HEAD', 'DELETE'].includes(spec.method);

    const form = document.createElement('form');
    form.className = 'dx-try-form';

    const field = (label: string, input: HTMLInputElement | HTMLTextAreaElement) => {
      const wrap = document.createElement('label');
      wrap.className = 'dx-try-field';
      const span = document.createElement('span');
      span.textContent = label;
      wrap.append(span, input);
      return wrap;
    };

    const urlInput = document.createElement('input');
    urlInput.type = 'url';
    urlInput.className = 'ds-input ds-mono';
    urlInput.value = spec.url;
    urlInput.required = true;
    form.append(field('Endpoint URL', urlInput));

    const paramInputs = new Map<string, HTMLInputElement>();
    for (const name of placeholders) {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'ds-input ds-mono';
      input.placeholder = name;
      input.addEventListener('input', () => {
        let next = spec.url;
        for (const [key, el] of paramInputs) {
          if (el.value.trim()) next = next.replaceAll(`{${key}}`, encodeURIComponent(el.value.trim()));
        }
        urlInput.value = next;
      });
      paramInputs.set(name, input);
      form.append(field(`Path: ${name}`, input));
    }

    const tokenInput = document.createElement('input');
    tokenInput.type = 'password';
    tokenInput.className = 'ds-input ds-mono';
    tokenInput.placeholder = spec.auth ? 'Bearer token (required)' : 'Bearer token (optional)';
    tokenInput.autocomplete = 'off';
    form.append(field('Authorization', tokenInput));

    let bodyInput: HTMLTextAreaElement | null = null;
    if (hasBody) {
      bodyInput = document.createElement('textarea');
      bodyInput.className = 'ds-textarea ds-mono';
      bodyInput.rows = 6;
      bodyInput.value = spec.body ?? '{\n  \n}';
      form.append(field('JSON body', bodyInput));
    }

    const actions = document.createElement('div');
    actions.className = 'dx-try-actions';
    const sendBtn = document.createElement('button');
    sendBtn.type = 'submit';
    sendBtn.className = 'ds-btn ds-btn--primary ds-btn--sm';
    sendBtn.textContent = `Send ${spec.method}`;

    const curlBtn = document.createElement('button');
    curlBtn.type = 'button';
    curlBtn.className = 'ds-btn ds-btn--secondary ds-btn--sm';
    curlBtn.textContent = 'Copy cURL';
    curlBtn.addEventListener('click', () => {
      void copy(
        buildCurl(spec.method, urlInput.value.trim(), tokenInput.value.trim(), bodyInput?.value.trim() ?? ''),
        'cURL command copied',
      );
    });
    actions.append(sendBtn, curlBtn);
    form.append(actions);

    const output = document.createElement('div');
    output.className = 'dx-try-output';
    output.hidden = true;
    const statusLine = document.createElement('p');
    statusLine.className = 'dx-try-status';
    const pre = document.createElement('pre');
    pre.className = 'dx-try-pre';
    output.append(statusLine, pre);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const targetUrl = urlInput.value.trim();
      if (!/^https?:\/\//i.test(targetUrl)) {
        output.hidden = false;
        statusLine.textContent = 'Invalid URL';
        statusLine.dataset.tone = 'danger';
        pre.textContent = 'Use an http:// or https:// URL.';
        return;
      }
      sendBtn.disabled = true;
      sendBtn.textContent = 'Sending…';
      output.hidden = false;
      statusLine.textContent = 'Waiting for response…';
      statusLine.dataset.tone = '';
      pre.textContent = '';

      const headers: Record<string, string> = { Accept: 'application/json, text/plain;q=0.9, */*;q=0.8' };
      const token = tokenInput.value.trim();
      if (token) headers.Authorization = `Bearer ${token}`;
      const body = bodyInput?.value.trim();
      if (hasBody && body) headers['Content-Type'] = 'application/json';

      const started = performance.now();
      try {
        const res = await fetch(targetUrl, {
          method: spec.method,
          headers,
          ...(hasBody && body ? { body } : {}),
        });
        const elapsed = Math.round(performance.now() - started);
        const text = await res.text();
        let formatted = text;
        try {
          formatted = JSON.stringify(JSON.parse(text), null, 2);
        } catch {
          // Keep plain text when response is not JSON.
        }
        statusLine.textContent = `${res.status} ${res.statusText} · ${elapsed} ms`;
        statusLine.dataset.tone = res.ok ? 'success' : 'danger';
        pre.textContent = formatted || '(empty response body)';
      } catch (error) {
        statusLine.textContent = 'Request blocked or failed';
        statusLine.dataset.tone = 'danger';
        pre.textContent = `${error instanceof Error ? error.message : 'Network error'}\n\nTip: Browsers block cross-origin requests unless the API server enables CORS. Use "Copy cURL" to run this call from your terminal.`;
      } finally {
        sendBtn.disabled = false;
        sendBtn.textContent = `Send ${spec.method}`;
      }
    });

    host.replaceChildren(form, output);
  }
}
