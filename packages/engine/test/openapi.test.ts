import { API_LAYOUT, renderBody, renderSidebar, toMarkdown } from '@mdxnew/renderer';
import { afterAll, describe, expect, it } from 'vitest';
import { loadProject, openContent } from '../src/index.ts';
import { type Fixture, fixture } from './fixture.ts';

const made: Fixture[] = [];
afterAll(() => {
  for (const f of made) f.dispose();
});

const spec = `
openapi: 3.1.0
info: { title: Kestrel API, version: "1", description: "Send webhooks. Reliably." }
servers: [{ url: https://api.kestrel.example }]
security: [{ key: [] }]
tags: [{ name: Deliveries }, { name: Endpoints }]
paths:
  /endpoints:
    post:
      operationId: createEndpoint
      summary: Create an endpoint
      tags: [Endpoints]
      requestBody:
        content:
          application/json:
            schema: { $ref: './schemas.yaml#/Endpoint' }
      responses: { "201": { description: Created } }
  /deliveries/{id}:
    parameters: [{ name: id, in: path, required: true, schema: { type: string } }]
    get:
      operationId: getDelivery
      summary: Get a delivery
      tags: [Deliveries]
      responses:
        "200":
          description: The delivery.
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Delivery' }
components:
  schemas:
    Delivery:
      type: object
      required: [id]
      properties:
        id: { type: string, format: uuid }
        status: { type: string, enum: [sent, failed] }
        retryOf: { $ref: '#/components/schemas/Delivery' }
`;

const files = {
  'docs.config.json': { name: 'Kestrel', openapi: [{ spec: 'openapi/api.yaml' }] },
  'docs/index.md': '# Home\n\n[API](/api/deliveries/getdelivery)',
  'openapi/api.yaml': spec,
  'openapi/schemas.yaml':
    'Endpoint:\n  type: object\n  required: [url]\n  properties:\n    url: { type: string, format: uri }\n',
};

async function open(overrides: Record<string, string | object> = {}) {
  const f = fixture({ ...files, ...overrides });
  made.push(f);
  return openContent(loadProject(f.root));
}

describe('API reference from OpenAPI', () => {
  it('makes a page per operation, grouped by tag in the declared order', async () => {
    const content = await open();
    expect(content.diagnostics).toEqual([]);
    const api = content.nav.latest!.find((item) => item.title === 'Kestrel API')!;
    expect(api.route).toBe('/api');
    expect(api.children?.map((g) => [g.title, g.children?.map((p) => p.title)])).toEqual([
      ['Deliveries', ['Get a delivery']],
      ['Endpoints', ['Create an endpoint']],
    ]);
    expect(content.pages.flatMap((p) => content.resolve(p).diagnostics)).toEqual([]);
  });

  it('describes parameters, fields and examples, including referenced files and cycles', async () => {
    const content = await open();
    const read = (key: string) => toMarkdown(content.resolve(content.find('latest', key)!).variants[0]!.tree);
    const get = read('api/deliveries/getdelivery');
    expect(get).toContain('`id` (string, required)');
    expect(get).toContain('Allowed values: `sent`, `failed`');
    expect(get).toContain('"id": "3fa85f64-5717-4562-b3fc-2c963f66afa6"');
    expect(get).toContain('curl -X GET \\\n  "https://api.kestrel.example/deliveries/$id"');
    const post = read('api/endpoints/createendpoint');
    expect(post).toContain('`url` (string (uri), required)');
    expect(post).toContain('Authorization: Bearer $API_KEY');
  });

  it('writes the call in three languages and keeps keys out of the code', async () => {
    const content = await open();
    const page = content.find('latest', 'api/endpoints/createendpoint')!;
    const markdown = toMarkdown(content.resolve(page).variants[0]!.tree);
    expect(markdown).toContain("await fetch(`https://api.kestrel.example/endpoints`, {\n  method: 'POST'");
    // biome-ignore lint/suspicious/noTemplateCurlyInString: this is the text of the written code.
    expect(markdown).toContain('Authorization: `Bearer ${process.env.API_KEY}`');
    expect(markdown).toContain('response = requests.post(');
    expect(markdown).toContain(`"Authorization": f"Bearer {os.environ['API_KEY']}"`);
    expect(page.method).toBe('post');
  });

  it('puts the examples beside the page and the method in the sidebar', async () => {
    const content = await open();
    const page = content.find('latest', 'api/deliveries/getdelivery')!;
    const { html } = await renderBody(content.resolve(page).variants[0]!.tree);
    expect(html.startsWith(API_LAYOUT)).toBe(true);
    // Reading order on a phone: the endpoint, then the example, then the details.
    expect(html.indexOf('/deliveries/{id}')).toBeLessThan(html.indexOf('data-example="request"'));
    expect(html.indexOf('data-example="request"')).toBeLessThan(html.indexOf('dx-api-main'));
    expect(html).toContain('data-example="response"');
    expect(html).toContain('data-api-try=');
    expect(html).toContain('Try it');
    const sidebar = renderSidebar({ nav: content.nav.latest!, route: page.route, basePath: '/' });
    expect(sidebar).toContain('<span class="dx-method" data-method="get">get</span>');
  });

  it('explains a bad or unsupported description instead of failing silently', async () => {
    const content = await open({ 'openapi/api.yaml': 'swagger: "2.0"\ninfo: { title: x }\n' });
    expect(content.diagnostics).toContainEqual(
      expect.objectContaining({ code: 'openapi', message: expect.stringContaining('Swagger 2.0') }),
    );
  });

  it('does not read files outside the project', async () => {
    const content = await open({
      'openapi/api.yaml':
        'openapi: 3.0.0\ninfo: { title: x }\npaths: { /a: { $ref: "../../../../etc/hosts#/x" } }\n',
    });
    expect(content.diagnostics.find((d) => d.code === 'openapi')?.message).toMatch(/outside|does not exist/);
  });
});
