/**
 * The built-in documentation agent: a task in, a stream of events out.
 *
 * It is the same loop the MCP server and the command line drive, with the same tools, so a
 * person who asks the dashboard to "document the new webhook retries" gets the same
 * behaviour as an agent working from a terminal. What differs is where the work lands: the
 * run proposes changes in the database, and a person applies them.
 *
 * The token's scopes decide which tools exist at all. An agent that may only read is never
 * offered a tool that writes, so a mistake in the prompt cannot become a mistake in the
 * files.
 */

import { type ModelPort, runAgent } from '@mdxnew/agent-core';
import type { AgentRunEvent, AgentTokenScope } from '@mdxnew/api-contract';
import type { Audit } from './audit.ts';
import type { AgentChanges } from './changes.ts';
import type { Checkouts } from './checkouts.ts';
import { allows } from './tokens.ts';
import { createLeakLedger, documentationTools } from './tools.ts';

export interface RunDependencies {
  changes: AgentChanges;
  checkouts: Checkouts;
  audit: Audit;
  /** The model this project chose, or null when none is set up. */
  modelFor(projectId: string): Promise<ModelPort | null>;
}

export interface RunInput {
  projectId: string;
  /** What the person asked for, in their words. */
  task: string;
  /** Who is asking: `user:<id>` or `agent:<token id>`. */
  actor: string;
  scopes: AgentTokenScope[];
  signal?: AbortSignal;
}

/** The instructions that apply to every run. */
function systemPrompt(name: string, contentDir: string): string {
  return `You are the documentation agent for ${name}.

You manage documentation in ${contentDir}/ as well as site theme (theme.json), sidebar
navigation (_meta.json), redirects (redirects.txt), and SEO health. You cannot write
directly to the published branch: every change you make is a reviewable proposal that a
person approves and merges. Say so when you propose something.

How to work:
- Read before you write. Use list_pages, read_page, search_pages, get_navigation,
  get_theme, get_site_config, or audit_seo to inspect the real project first.
- When changing the visual theme with update_theme, check contrastWarnings and pass
  autoFixContrast: true if any custom colour fails WCAG AA (4.5:1).
- When moving or deleting pages, propose a redirect with add_redirect so old URLs never break.
- Prefer one change that touches several files over several separate changes when edits
  belong together (use propose_changes).
- Run validate_docs after proposing, and report any broken links or warnings honestly.
- Never invent an address, command, option, or version. Keep answers direct and concise.`;
}

export async function* runDocumentationAgent(
  deps: RunDependencies,
  input: RunInput,
): AsyncGenerator<AgentRunEvent> {
  const { changes, checkouts, audit } = deps;
  const proposed: { id: string; title: string }[] = [];

  const model = await deps.modelFor(input.projectId);
  if (!model) {
    await audit.record(input.projectId, {
      actor: input.actor,
      action: 'agent.run',
      outcome: 'refused',
      detail: { reason: 'no model', task: input.task.slice(0, 200) },
    });
    yield {
      type: 'done',
      outcome: 'failed',
      steps: 0,
      inputTokens: 0,
      outputTokens: 0,
      answer: '',
      reason: 'This project has no model set up. Choose one in the assistant settings first.',
      changes: [],
    };
    return;
  }

  let checkout: Awaited<ReturnType<Checkouts['refresh']>>;
  try {
    checkout = await checkouts.refresh(input.projectId);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'The repository could not be fetched.';
    await audit.record(input.projectId, {
      actor: input.actor,
      action: 'agent.run',
      outcome: 'failed',
      detail: { reason, task: input.task.slice(0, 200) },
    });
    yield {
      type: 'done',
      outcome: 'failed',
      steps: 0,
      inputTokens: 0,
      outputTokens: 0,
      answer: '',
      reason,
      changes: [],
    };
    return;
  }

  const workspace = await checkouts.workspaceFor(input.projectId);
  const options = await checkouts.optionsFor(input.projectId);
  if (!workspace || !options) {
    yield {
      type: 'done',
      outcome: 'failed',
      steps: 0,
      inputTokens: 0,
      outputTokens: 0,
      answer: '',
      reason: 'The checkout could not be read.',
      changes: [],
    };
    return;
  }

  const tools = documentationTools({
    projectId: input.projectId,
    actor: input.actor,
    workspace,
    options,
    accessDefault: checkout.accessDefault,
    changes,
    // One ledger for this run: the read tools fill it and the propose tools check it.
    ledger: createLeakLedger(),
    proposed,
  });
  const allowed = allows(input.scopes, 'write') ? tools : tools.filter((entry) => !entry.writes);

  await audit.record(input.projectId, {
    actor: input.actor,
    action: 'agent.run',
    detail: {
      task: input.task.slice(0, 500),
      commit: checkout.commit,
      branch: checkout.branch,
      tools: allowed.map((entry) => entry.name),
    },
  });

  let outcome: 'answered' | 'stopped' | 'failed' = 'failed';
  let reason: string | undefined;
  let steps = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let answer = '';

  for await (const event of runAgent(
    model,
    { task: input.task, tools: allowed },
    {
      system: systemPrompt(checkout.name, checkout.contentDir),
      ...(input.signal ? { signal: input.signal } : {}),
    },
  )) {
    if (event.type === 'text') {
      yield { type: 'text', text: event.text };
    } else if (event.type === 'tool') {
      yield {
        type: 'tool',
        name: event.call.name,
        status: event.status,
        ...(event.result === undefined ? {} : { result: event.result }),
      };
    } else {
      outcome = event.outcome;
      steps = event.steps;
      inputTokens = event.inputTokens;
      outputTokens = event.outputTokens;
      answer = event.answer;
      if (event.reason) reason = event.reason;
    }
  }

  await audit.record(input.projectId, {
    actor: input.actor,
    action: 'agent.finished',
    outcome: outcome === 'failed' ? 'failed' : 'ok',
    detail: {
      outcome,
      steps,
      inputTokens,
      outputTokens,
      changes: proposed.map((change) => change.id),
      ...(reason ? { reason } : {}),
    },
  });

  yield {
    type: 'done',
    outcome,
    steps,
    inputTokens,
    outputTokens,
    answer,
    ...(reason ? { reason } : {}),
    changes: proposed,
  };
}
