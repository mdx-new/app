/**
 * The reader assistant: which model answers, what it may cost, and what it has cost.
 *
 * The screen is deliberately blunt about the two things an operator needs to decide: who
 * receives readers' questions, and how much this may spend. The key is written once and
 * never shown again; the panel only says whether one is stored.
 */
import type { AssistantSettings, AssistantUsage, ModelProviderKind } from '@mdxnew/api-contract';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { api } from '../api.ts';
import { keys, type UnansweredQuestion, useQuestions } from '../data.ts';
import { timeAgo } from '../format.ts';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { SelectField, TextField } from '../ui/field.tsx';
import { Page, Panel } from '../ui/page.tsx';
import { Callout, Loaded } from '../ui/states.tsx';
import { NeedsRole, useProject } from './project.tsx';

interface Answer {
  settings: AssistantSettings | null;
  usage: AssistantUsage;
}

const PROVIDERS: { value: ModelProviderKind; label: string; model: string }[] = [
  { value: 'anthropic', label: 'Anthropic', model: 'claude-sonnet-5-5' },
  { value: 'openai', label: 'OpenAI', model: 'gpt-4.1-mini' },
  { value: 'google', label: 'Google', model: 'gemini-2.5-flash' },
  { value: 'openai-compatible', label: 'Your own model server (Ollama, vLLM, a gateway)', model: 'llama3.1' },
];

/** Millionths of a currency unit, as a person would type it: 3.5 means 3.50. */
const toMicros = (value: string): number | null => {
  const number = Number(value.replace(',', '.'));
  return Number.isFinite(number) && number >= 0 ? Math.round(number * 1_000_000) : null;
};
const fromMicros = (value: number | null): string =>
  value === null ? '' : String(Math.round(value) / 1_000_000);

const money = (micros: number): string => (micros / 1_000_000).toFixed(2);

/** The settings form, this month's usage, and the cost panel of the reader assistant. */
export function AssistantScreen() {
  const { project, can } = useProject();
  const query = useQuery({
    queryKey: [...keys.project(project.id), 'assistant'],
    queryFn: () => api.get<Answer>(`/projects/${project.id}/assistant`),
  });

  return (
    <Page
      title="Assistant"
      description="Answer reader questions from the pages they can access, with citations. Abstains when the docs do not cover a topic."
      narrow
    >
      <Loaded query={query}>
        {(data) =>
          can('admin') ? (
            <div className="ds-stack st-column">
              <Settings data={data} />
              <Usage usage={data.usage} />
              <Questions />
            </div>
          ) : (
            <div className="ds-stack st-column">
              <Callout tone="info">An admin of the organization can change these settings.</Callout>
              <Usage usage={data.usage} />
              <Questions />
            </div>
          )
        }
      </Loaded>
    </Page>
  );
}

function Settings({ data }: { data: Answer }) {
  const { project } = useProject();
  const current = data.settings;
  const [enabled, setEnabled] = useState(current?.enabled ?? false);
  const [provider, setProvider] = useState<ModelProviderKind>(current?.provider ?? 'anthropic');
  const [model, setModel] = useState(current?.model ?? '');
  const [baseUrl, setBaseUrl] = useState(current?.baseUrl ?? '');
  const [apiKey, setApiKey] = useState('');
  const [store, setStore] = useState(current?.storeConversations ?? false);
  const [cap, setCap] = useState(fromMicros(current?.monthlyCapMicros ?? null));
  const [inputPrice, setInputPrice] = useState(fromMicros(current?.inputPriceMicros ?? 3_000_000));
  const [outputPrice, setOutputPrice] = useState(fromMicros(current?.outputPriceMicros ?? 15_000_000));

  const save = useAction(
    () =>
      api.put(`/projects/${project.id}/assistant`, {
        enabled,
        provider,
        model,
        baseUrl: baseUrl.trim() || null,
        ...(apiKey ? { apiKey } : {}),
        storeConversations: store,
        monthlyCapMicros: cap.trim() ? toMicros(cap) : null,
        ...(toMicros(inputPrice) === null ? {} : { inputPriceMicros: toMicros(inputPrice)! }),
        ...(toMicros(outputPrice) === null ? {} : { outputPriceMicros: toMicros(outputPrice)! }),
      }),
    {
      refresh: [keys.project(project.id)],
      done: 'Assistant settings saved',
      inline: true,
      onDone: () => setApiKey(''),
    },
  );

  const remove = useAction(() => api.delete(`/projects/${project.id}/assistant`), {
    refresh: [keys.project(project.id)],
    done: 'Assistant removed',
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.run();
  };

  return (
    <Panel title="Model">
      <form className="ds-stack st-form" onSubmit={submit}>
        <label className="ds-switch">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span>Answer readers’ questions on the published site</span>
        </label>

        <SelectField
          label="Who answers"
          value={provider}
          onChange={(e) => {
            const next = e.target.value as ModelProviderKind;
            setProvider(next);
            const preset = PROVIDERS.find((p) => p.value === next);
            if (preset && !model) setModel(preset.model);
          }}
          hint="The provider receives the question and the pages it needs. Nothing else is sent."
        >
          {PROVIDERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </SelectField>

        <TextField
          label="Model"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder={PROVIDERS.find((p) => p.value === provider)?.model}
          spellCheck={false}
          autoCapitalize="none"
          error={save.errorFor('model')}
          hint="The exact name the provider uses. It is never guessed from a prefix."
          required
        />

        <TextField
          label="Address"
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder="Leave empty for the provider’s own address"
          spellCheck={false}
          autoCapitalize="none"
          hint="Set this for a proxy, a gateway, or a model running on your own machine."
        />

        <TextField
          label="Key"
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={current?.hasKey ? 'A key is stored' : 'Paste the key'}
          hint={
            current?.hasKey
              ? 'Leave empty to keep the stored key. It is encrypted with APP_SECRET and never sent back to this page.'
              : 'Stored encrypted with APP_SECRET. A local model server often needs no key.'
          }
        />

        <label className="ds-switch">
          <input type="checkbox" checked={store} onChange={(e) => setStore(e.target.checked)} />
          <span>Keep questions and answers for 30 days</span>
        </label>
        <p className="ds-hint">
          Off by default. When on, emails, keys and tokens are removed before anything is stored, and each
          record is deleted after 30 days.
        </p>

        <div className="ds-stack">
          <TextField
            label="Monthly spending limit"
            value={cap}
            onChange={(e) => setCap(e.target.value)}
            inputMode="decimal"
            placeholder="No limit"
            hint="In your currency. The assistant stops answering when it is reached."
          />
          <TextField
            label="Price per million input tokens"
            value={inputPrice}
            onChange={(e) => setInputPrice(e.target.value)}
            inputMode="decimal"
            hint="Used to work out the cost. Check your provider’s current price."
          />
          <TextField
            label="Price per million output tokens"
            value={outputPrice}
            onChange={(e) => setOutputPrice(e.target.value)}
            inputMode="decimal"
          />
        </div>

        {save.errorFor() && <Callout tone="danger">{save.errorFor()}</Callout>}

        <div className="ds-row">
          <Button type="submit" variant="primary" busy={save.busy}>
            Save
          </Button>
          {current && (
            <Button variant="ghost" busy={remove.busy} onClick={() => remove.run()}>
              Remove the assistant
            </Button>
          )}
        </div>
      </form>
    </Panel>
  );
}

function Usage({ usage }: { usage: AssistantUsage }) {
  const share = usage.share ?? 0;
  return (
    <Panel title={`This month (${usage.month})`}>
      <div className="ds-stack">
        <dl className="ds-kv">
          <dt>Questions</dt>
          <dd>{usage.questions}</dd>
          <dt>Tokens</dt>
          <dd>
            {usage.inputTokens.toLocaleString()} in, {usage.outputTokens.toLocaleString()} out
          </dd>
          <dt>Cost</dt>
          <dd>
            {money(usage.costMicros)}
            {usage.capMicros !== null && ` of ${money(usage.capMicros)}`}
          </dd>
        </dl>
        {usage.capMicros !== null && (
          <div
            className="ds-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(share * 100)}
            aria-label="Share of the monthly limit used"
          >
            <span style={{ width: `${Math.round(share * 100)}%` }} />
          </div>
        )}
        {usage.capMicros !== null && share >= 0.8 && (
          <Callout tone="warning">
            {share >= 1
              ? 'The limit is reached, so the assistant is not answering. It starts again next month.'
              : 'Most of this month’s limit is used. The assistant stops when it is reached.'}
          </Callout>
        )}
        <p className="ds-muted t-small">
          Costs are worked out from the prices above and the tokens the provider reported. They are a close
          estimate, not your provider’s invoice.
        </p>
      </div>
    </Panel>
  );
}

const WHY: Record<UnansweredQuestion['kind'], string> = {
  'no-pages': 'Nothing matched',
  abstained: 'Refused to guess',
  failed: 'Run failed',
};

/** What readers asked and the documentation could not answer: a to-do list for writers. */
function Questions() {
  const { project, can } = useProject();
  const questions = useQuestions(project.id, true);
  const dismiss = useAction((id: string) => api.delete(`/projects/${project.id}/questions/${id}`), {
    refresh: [[...keys.project(project.id), 'questions']],
    done: 'Question dismissed',
  });

  return (
    <Panel title="Questions the docs could not answer">
      <Loaded query={questions}>
        {(list) =>
          list.length === 0 ? (
            <p className="ds-muted">
              Nothing yet. When the assistant cannot answer a reader from these pages, the question appears
              here, so a writer can see what the documentation is missing.
            </p>
          ) : (
            <div className="ds-table-wrap">
              <table className="ds-table st-table">
                <thead>
                  <tr>
                    <th scope="col">Question</th>
                    <th scope="col">Why</th>
                    <th scope="col">Asked</th>
                    {can('reviewer') && (
                      <th scope="col">
                        <span className="ds-sr-only">Actions</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {list.map((one) => (
                    <tr key={one.id}>
                      <td data-label="Question">{one.question}</td>
                      <td className="st-nowrap" data-label="Why">
                        {WHY[one.kind]}
                      </td>
                      <td className="st-nowrap" data-label="Asked">
                        {one.asks > 1 && `${one.asks}× · `}
                        {timeAgo(one.lastAskedAt)}
                      </td>
                      {can('reviewer') && (
                        <td className="st-end">
                          <Button small variant="danger" onClick={() => dismiss.run(one.id)}>
                            Dismiss
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </Loaded>
    </Panel>
  );
}

export function AssistantNeedsRole() {
  return <NeedsRole needed="admin" />;
}
