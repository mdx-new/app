/**
 * The Ask dialog: a question goes to the server, and the answer is written into the panel
 * as it arrives.
 *
 * Two things matter here beyond looking right:
 *
 * - The answer is built as DOM nodes, never as HTML from the model. A page that has been
 *   fooled into writing a script tag or an image cannot make the browser act on it.
 * - The panel says where the answer came from and that it can be wrong. The sources stay
 *   one click away, which is the honest way to present a generated answer.
 */
import { all, config, toast } from './shared.ts';

interface Source {
  number: number;
  title: string;
  heading: string;
  url: string;
}

type Event =
  | { type: 'sources'; sources: Source[] }
  | { type: 'text'; text: string }
  | { type: 'abstain'; message: string; suggested: Source[] }
  | { type: 'done'; outcome: string; provider: string; model: string; answer?: string }
  | { type: 'error'; message: string };

const SAFE_LINK = /^(https?:\/\/|\/|#)/i;

/**
 * What is kept of a conversation and sent back with the next question.
 *
 * The server checks and cuts this again, whatever arrives; these numbers only keep the
 * request small and the reader's own copy tidy.
 */
const HISTORY_TURNS = 2;
const HISTORY_QUESTION_CHARS = 500;
const HISTORY_ANSWER_CHARS = 1_000;

interface Turn {
  question: string;
  answer: string;
}

/** Cuts text to a length, marking that it was cut. */
function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** One line of answer text, with `code`, **bold** and [links](url) turned into elements. */
function inline(text: string, sources: Map<number, Source>): Node[] {
  const nodes: Node[] = [];
  const pattern = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[([^\]]+)\]\(([^)\s]+)\))|(\[(\d+)\])/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > last) nodes.push(document.createTextNode(text.slice(last, at)));
    last = at + match[0].length;

    if (match[1]) {
      const code = document.createElement('code');
      code.className = 'ds-inline-code';
      code.textContent = match[1].slice(1, -1);
      nodes.push(code);
    } else if (match[2]) {
      const strong = document.createElement('strong');
      strong.textContent = match[2].slice(2, -2);
      nodes.push(strong);
    } else if (match[3]) {
      const label = match[4] ?? '';
      const href = match[5] ?? '';
      if (!SAFE_LINK.test(href)) {
        nodes.push(document.createTextNode(label));
      } else {
        const link = document.createElement('a');
        link.href = href;
        link.textContent = label;
        if (!href.startsWith('/') && !href.startsWith('#')) {
          link.rel = 'noreferrer noopener';
          link.target = '_blank';
        }
        nodes.push(link);
      }
    } else if (match[6]) {
      const number = Number(match[7]);
      const source = sources.get(number);
      if (!source) {
        nodes.push(document.createTextNode(match[6]));
      } else {
        const link = document.createElement('a');
        link.className = 'docs-cite';
        link.href = source.url;
        link.textContent = String(number);
        link.title = source.heading ? `${source.title} › ${source.heading}` : source.title;
        nodes.push(link);
      }
    }
  }
  if (last < text.length) nodes.push(document.createTextNode(text.slice(last)));
  return nodes;
}

/** The answer as blocks: fenced code stays code, everything else becomes a paragraph. */
function render(answer: string, sources: Map<number, Source>): Node[] {
  const nodes: Node[] = [];
  for (const block of answer.split(/\n{2,}/)) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    const fence = trimmed.match(/^```([\w-]*)\n([\s\S]*?)\n?```$/);
    if (fence) {
      const pre = document.createElement('pre');
      pre.className = 'docs-command';
      const code = document.createElement('code');
      code.textContent = fence[2] ?? '';
      pre.append(code);
      nodes.push(pre);
      continue;
    }
    const paragraph = document.createElement('p');
    for (const node of inline(trimmed.replace(/\n/g, ' '), sources)) paragraph.append(node);
    nodes.push(paragraph);
  }
  return nodes;
}

function sourceList(sources: Source[]): HTMLElement {
  const list = document.createElement('ol');
  list.className = 'docs-sources';
  for (const source of sources) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = source.url;
    link.textContent = source.heading ? `${source.title} › ${source.heading}` : source.title;
    item.append(link);
    list.append(item);
  }
  return list;
}

export function setUpAsk(): void {
  const dialog = document.getElementById('ask');
  if (!(dialog instanceof HTMLDialogElement) || !config.askUrl) return;
  const body = dialog.querySelector<HTMLElement>('.docs-ask-body');
  const form = dialog.querySelector<HTMLFormElement>('.docs-ask-form');
  const input = dialog.querySelector<HTMLInputElement>('#ask-input');
  if (!body || !form || !input) return;

  let running: AbortController | undefined;
  // The conversation belongs to this page. Opening another page is a full navigation
  // that starts this script again, and the button below starts one without leaving.
  let history: Turn[] = [];
  let historyPage = location.pathname;

  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'ds-btn ds-btn--ghost ds-btn--sm';
  clear.textContent = 'Clear';
  clear.title = 'Start a new conversation';
  clear.hidden = true;
  form.append(clear);

  /** Forgets the earlier exchange; the next question is asked on its own. */
  const startOver = () => {
    history = [];
    historyPage = location.pathname;
    clear.hidden = true;
  };

  clear.addEventListener('click', () => {
    startOver();
    body.replaceChildren();
    input.focus();
  });

  const open = () => {
    // A page restored from the browser's cache may belong to an older conversation.
    if (historyPage !== location.pathname) startOver();
    if (!dialog.open) dialog.showModal();
    input.focus();
  };

  for (const button of all('[data-ask-open]')) button.addEventListener('click', open);

  // Closing the panel stops the request, so a reader who changes their mind is not billed.
  dialog.addEventListener('close', () => running?.abort());

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question) return;

    running?.abort();
    const controller = new AbortController();
    running = controller;

    // A conversation belongs to one page; a question asked after moving on starts fresh.
    if (historyPage !== location.pathname) startOver();

    body.replaceChildren();
    const status = document.createElement('p');
    status.className = 'ds-muted';
    status.textContent = 'Reading the documentation…';
    body.append(status);

    const answer = document.createElement('div');
    answer.className = 'docs-ask-answer';
    const sources = new Map<number, Source>();
    let written = '';

    const showSources = (list: Source[]) => {
      for (const source of list) sources.set(source.number, source);
      const existing = body.querySelector('.docs-sources');
      if (existing) existing.remove();
      if (list.length) body.append(sourceList(list));
    };

    try {
      const response = await fetch(config.askUrl!, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          question,
          route: location.pathname,
          ...(history.length ? { history } : {}),
        }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        throw new Error(
          response.status === 401
            ? 'Sign in to ask this documentation.'
            : 'The assistant is not available right now.',
        );
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finished = false;

      const handle = (event: Event) => {
        if (event.type === 'sources') {
          showSources(event.sources);
        } else if (event.type === 'text') {
          if (!written) {
            status.remove();
            body.prepend(answer);
          }
          written += event.text;
          answer.replaceChildren(...render(written, sources));
        } else if (event.type === 'abstain') {
          status.remove();
          answer.remove();
          const note = document.createElement('p');
          note.textContent = event.message;
          body.prepend(note);
          showSources(event.suggested);
        } else if (event.type === 'error') {
          status.remove();
          const note = document.createElement('p');
          note.className = 'ds-muted';
          note.textContent = event.message;
          body.prepend(note);
        } else if (event.type === 'done') {
          finished = true;
          status.remove();
          // The server sends the checked answer last: it has had remote images and links
          // to unknown hosts removed, so it replaces whatever was streamed.
          if (event.answer && event.answer !== written) {
            written = event.answer;
            answer.replaceChildren(...render(written, sources));
          }
          if (event.outcome === 'answered') {
            // Keep this exchange for a follow-up, and offer a way to start over.
            if (written) {
              history = [
                ...history,
                {
                  question: clip(question, HISTORY_QUESTION_CHARS),
                  answer: clip(written, HISTORY_ANSWER_CHARS),
                },
              ].slice(-HISTORY_TURNS);
              clear.hidden = false;
            }
            const note = document.createElement('p');
            note.className = 'docs-ask-note ds-muted';
            note.textContent = `Answered by ${event.provider} from the pages above. It can be wrong, so check the source.`;
            body.append(note);
          }
        }
      };

      while (!finished) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const chunk = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          for (const line of chunk.split('\n')) {
            if (!line.startsWith('data:')) continue;
            try {
              handle(JSON.parse(line.slice(5).trim()) as Event);
            } catch {
              // A half-written event is not worth failing the whole answer over.
            }
          }
          boundary = buffer.indexOf('\n\n');
        }
      }
      if (!written && !finished) status.textContent = 'No answer arrived. Try again.';
    } catch (error) {
      if (controller.signal.aborted) return;
      status.remove();
      const note = document.createElement('p');
      note.className = 'ds-muted';
      note.textContent =
        error instanceof Error && error.message
          ? error.message
          : 'The assistant could not answer. Search still works.';
      body.prepend(note);
      toast('The assistant could not answer', 'danger');
    } finally {
      if (running === controller) running = undefined;
    }
  });
}
