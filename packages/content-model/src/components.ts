/**
 * The components a page may use without writing any code. This list is the single
 * definition: the compiler checks pages against it, the renderer draws each one, and
 * the agent guide generated for a repository is written from it.
 */

export type PropKind = 'string' | 'number' | 'boolean' | 'strings';

export interface ComponentSpec {
  description: string;
  example: string;
  props: Record<string, PropKind | readonly string[]>;
  required?: string[];
}

export const CALLOUT_TYPES = ['note', 'tip', 'important', 'warning', 'danger', 'success'] as const;

export const BUILT_IN_COMPONENTS: Record<string, ComponentSpec> = {
  Callout: {
    description: 'A highlighted note. `> [!NOTE]` works too.',
    example: '<Callout type="warning" title="Rate limits">Slow down.</Callout>',
    props: { type: CALLOUT_TYPES, title: 'string', icon: 'string' },
  },
  Tabs: {
    description: 'Alternatives the reader switches between. Same labels stay in step across the site.',
    example: '<Tabs>\n<Tab title="npm">…</Tab>\n<Tab title="pnpm">…</Tab>\n</Tabs>',
    props: { sync: 'string' },
  },
  Tab: {
    description: 'One panel inside Tabs.',
    example: '',
    props: { title: 'string' },
    required: ['title'],
  },
  CodeGroup: {
    description: 'Several code blocks shown as tabs.',
    example: '<CodeGroup>\n\n```bash npm\nnpm i x\n```\n\n```bash pnpm\npnpm add x\n```\n\n</CodeGroup>',
    props: { sync: 'string' },
  },
  Steps: {
    description: 'A numbered procedure.',
    example: '<Steps>\n<Step title="Install">…</Step>\n</Steps>',
    props: {},
  },
  Step: {
    description: 'One step inside Steps.',
    example: '',
    props: { title: 'string' },
    required: ['title'],
  },
  Cards: { description: 'A grid of cards.', example: '<Cards cols={2}>…</Cards>', props: { cols: 'number' } },
  Card: {
    description: 'A titled box, optionally a link.',
    example: '<Card title="Quickstart" href="/quickstart" icon="zap">Five minutes.</Card>',
    props: { title: 'string', href: 'string', icon: 'string' },
    required: ['title'],
  },
  Columns: {
    description: 'Side-by-side content.',
    example: '<Columns cols={2}>…</Columns>',
    props: { cols: 'number' },
  },
  Hero: {
    description:
      'A landing-page opening: a large title, a line under it, and whatever you put inside, usually buttons.',
    example:
      '<Hero title="Ship the docs" tagline="Straight from your repository.">\n<Button href="/quickstart">Quickstart</Button>\n</Hero>',
    props: { title: 'string', tagline: 'string', image: 'string', align: ['start', 'center'] },
    required: ['title'],
  },
  Button: {
    description: 'A link drawn as a button, for landing pages.',
    example: '<Button href="/quickstart" icon="zap">Quickstart</Button>',
    props: { href: 'string', variant: ['primary', 'secondary'], icon: 'string' },
    required: ['href'],
  },
  Column: { description: 'One column inside Columns.', example: '', props: {} },
  AccordionGroup: { description: 'A stack of accordions.', example: '', props: {} },
  Accordion: {
    description: 'Content hidden until opened.',
    example: '<Accordion title="Why?">Because.</Accordion>',
    props: { title: 'string', open: 'boolean', icon: 'string' },
    required: ['title'],
  },
  Badge: {
    description: 'A small label inside text.',
    example: '<Badge variant="success">Stable</Badge>',
    props: { variant: ['neutral', 'success', 'warning', 'danger', 'info'], icon: 'string' },
  },
  FileTree: {
    description: 'A folder structure written as a Markdown list. End folder names with /.',
    example: '<FileTree>\n\n- docs/\n  - index.mdx\n\n</FileTree>',
    props: {},
  },
  ParamField: {
    description: 'One request parameter.',
    example: '<ParamField query="limit" type="integer" default="20">How many to return.</ParamField>',
    props: {
      name: 'string',
      query: 'string',
      path: 'string',
      body: 'string',
      header: 'string',
      type: 'string',
      required: 'boolean',
      default: 'string',
      deprecated: 'boolean',
    },
  },
  ResponseField: {
    description: 'One field of a response.',
    example: '<ResponseField name="id" type="string" required>The id.</ResponseField>',
    props: { name: 'string', type: 'string', required: 'boolean', default: 'string', deprecated: 'boolean' },
    required: ['name'],
  },
  RequestExample: {
    description:
      'Example requests shown beside the page text on wide screens. Put one code block per language inside. Optional method and url enable an interactive "Try it" playground.',
    example:
      '<RequestExample method="POST" url="https://api.example.com/events">\n\n```bash cURL\ncurl https://api.example.com/events\n```\n\n</RequestExample>',
    props: { method: 'string', url: 'string', auth: 'boolean', body: 'string' },
  },
  ResponseExample: {
    description: 'Example responses, one code block each, shown under the request examples.',
    example: '<ResponseExample>\n\n```json 200\n{ "ok": true }\n```\n\n</ResponseExample>',
    props: {},
  },
  Sidenote: {
    description:
      'A remark in the margin: a definition, a why, a version note. Footnotes (`[^1]`) are shown the same way.',
    example: 'Tokens expire after an hour<Sidenote>Set in the dashboard.</Sidenote>.',
    props: {},
  },
  Tooltip: {
    description: 'A short explanation shown on hover or focus.',
    example: '<Tooltip tip="Application programming interface">API</Tooltip>',
    props: { tip: 'string' },
    required: ['tip'],
  },
  Icon: {
    description: 'An icon from the built-in set, or your own SVG file.',
    example: '<Icon name="zap" />',
    props: { name: 'string', size: 'number', label: 'string' },
    required: ['name'],
  },
  Frame: {
    description: 'A bordered frame around an image or video, with an optional caption.',
    example: '<Frame caption="The dashboard">![Dashboard](./_assets/dash.png)</Frame>',
    props: { caption: 'string' },
  },
  Image: {
    description: 'An image with an optional separate version for dark mode.',
    example: '<Image src="./_assets/flow.png" dark="./_assets/flow-dark.png" alt="Request flow" />',
    props: { src: 'string', dark: 'string', alt: 'string', title: 'string' },
    required: ['src', 'alt'],
  },
  Version: {
    description: 'Content that only exists in some versions.',
    example: '<Version since="v3">New in v3.</Version>',
    props: { since: 'string', until: 'string' },
  },
  Audience: {
    description: 'Content only some readers may see. The server removes it for everyone else.',
    example: '<Audience only="staff">Internal note.</Audience>',
    props: { only: 'strings' },
    required: ['only'],
  },
};

/** Names used by other documentation tools, mapped onto ours so pages move over unchanged. */
export const COMPONENT_ALIASES: Record<string, { name: string; props?: Record<string, string> }> = {
  Note: { name: 'Callout', props: { type: 'note' } },
  Info: { name: 'Callout', props: { type: 'note' } },
  Tip: { name: 'Callout', props: { type: 'tip' } },
  Warning: { name: 'Callout', props: { type: 'warning' } },
  Danger: { name: 'Callout', props: { type: 'danger' } },
  Check: { name: 'Callout', props: { type: 'success' } },
  CardGroup: { name: 'Cards' },
  Expandable: { name: 'Accordion' },
};

/** Ordinary HTML tags that may be written in a page. Scripts, styles and forms are not among them. */
export const SAFE_HTML_TAGS = new Set(
  (
    'a abbr audio b blockquote br caption cite code col colgroup dd del details dfn div dl dt em ' +
    'figcaption figure h1 h2 h3 h4 h5 h6 hr i iframe img ins kbd li mark ol p picture pre q s samp ' +
    'small source span strong sub summary sup table tbody td tfoot th thead tr u ul var video wbr'
  ).split(' '),
);

export const SAFE_HTML_ATTRIBUTES = new Set(
  (
    'class id title lang dir role href target rel src srcset sizes alt width height loading align ' +
    'colspan rowspan start reversed type open controls loop muted autoplay playsinline poster media ' +
    'allow allowfullscreen datetime cite name'
  ).split(' '),
);
