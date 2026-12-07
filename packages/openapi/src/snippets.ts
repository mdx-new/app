/**
 * Writes the same API call in three languages, so a reader can copy the one they use.
 * Values are examples from the API description; secrets are always read from the
 * environment and never written into the code.
 */

export interface Call {
  /** Upper case, such as "POST". */
  method: string;
  /** Full address, with path placeholders still in braces: /events/{event_id}. */
  url: string;
  /** Query parameters the call cannot do without. */
  query: [name: string, value: string][];
  /** Headers the call cannot do without, besides sign-in and content type. */
  headers: [name: string, value: string][];
  /** Whether the call needs an API key. */
  signedIn: boolean;
  /** A JSON request body, when the operation takes one. */
  body?: unknown;
}

export const SNIPPETS: { label: string; lang: string; write(call: Call): string }[] = [
  { label: 'cURL', lang: 'bash', write: curl },
  { label: 'JavaScript', lang: 'js', write: javascript },
  { label: 'Python', lang: 'python', write: python },
];

/** A path placeholder becomes a variable name every language accepts. */
const variable = (name: string) => name.replace(/\W+/g, '_').replace(/^(?=\d)/, '_');

const address = (call: Call, placeholder: (name: string) => string) =>
  call.url.replace(/\{([^}]+)\}/g, (_, name: string) => placeholder(variable(name))) +
  (call.query.length
    ? `?${call.query.map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`).join('&')}`
    : '');

function curl(call: Call): string {
  const shellString = (value: string) => `"${value.replace(/(["\\`])/g, '\\$1')}"`;
  // The address gets its own line, so a long one is still readable in a narrow column.
  const parts = [`curl -X ${call.method}`, `"${address(call, (name) => `$${name}`)}"`];
  if (call.signedIn) parts.push('-H "Authorization: Bearer $API_KEY"');
  for (const [name, value] of call.headers) parts.push(`-H ${shellString(`${name}: ${value}`)}`);
  if (call.body !== undefined) {
    parts.push('-H "Content-Type: application/json"');
    parts.push(`-d '${JSON.stringify(call.body, null, 2).replace(/'/g, "'\\''")}'`);
  }
  return parts.join(' \\\n  ');
}

function javascript(call: Call): string {
  const headers: string[] = [];
  // biome-ignore lint/suspicious/noTemplateCurlyInString: the braces belong to the code being written.
  if (call.signedIn) headers.push('Authorization: `Bearer ${process.env.API_KEY}`');
  for (const [name, value] of call.headers) headers.push(`${JSON.stringify(name)}: ${JSON.stringify(value)}`);
  if (call.body !== undefined) headers.push("'Content-Type': 'application/json'");

  const options: string[] = [];
  if (call.method !== 'GET') options.push(`method: '${call.method}'`);
  if (headers.length) options.push(`headers: {\n    ${headers.join(',\n    ')},\n  }`);
  if (call.body !== undefined)
    options.push(`body: JSON.stringify(${JSON.stringify(call.body, null, 2).replace(/\n/g, '\n  ')})`);

  const url = `\`${address(call, (name) => `\${${name}}`)}\``;
  const settings = options.length ? `, {\n  ${options.join(',\n  ')},\n}` : '';
  return `const response = await fetch(${url}${settings});\n\nconst data = await response.json();`;
}

function python(call: Call): string {
  const headers: string[] = [];
  if (call.signedIn) headers.push(`"Authorization": f"Bearer {os.environ['API_KEY']}"`);
  for (const [name, value] of call.headers) headers.push(`${JSON.stringify(name)}: ${JSON.stringify(value)}`);

  const url = address(call, (name) => `{${name}}`);
  const known = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(call.method);
  const args = [`${url.includes('{') ? 'f' : ''}${JSON.stringify(url)}`];
  if (headers.length) args.push(`headers={${headers.join(', ')}}`);
  if (call.body !== undefined) args.push(`json=${pythonValue(call.body, 1)}`);
  if (!known) args.unshift(JSON.stringify(call.method));

  return (
    `${call.signedIn ? 'import os\n' : ''}import requests\n\n` +
    `response = requests.${known ? call.method.toLowerCase() : 'request'}(\n    ${args.join(',\n    ')},\n)\n` +
    'print(response.json())'
  );
}

/** JSON and Python agree on most things; true, false and null are the exceptions. */
function pythonValue(value: unknown, depth: number): string {
  if (value === null) return 'None';
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  if (typeof value !== 'object') return JSON.stringify(value);
  const inner = '    '.repeat(depth + 1);
  const outer = '    '.repeat(depth);
  const items = Array.isArray(value)
    ? value.map((item) => pythonValue(item, depth + 1))
    : Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${pythonValue(item, depth + 1)}`);
  const [open, close] = Array.isArray(value) ? ['[', ']'] : ['{', '}'];
  return items.length ? `${open}\n${inner}${items.join(`,\n${inner}`)},\n${outer}${close}` : open + close;
}
