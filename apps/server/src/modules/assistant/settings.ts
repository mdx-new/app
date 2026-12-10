/**
 * The assistant's settings for one project, and what it has cost this month.
 *
 * The model key is the only secret here. It is encrypted with APP_SECRET and stored in the
 * `secret` table, so a copy of the database on its own reveals nothing, and it is never
 * sent back to the dashboard: the screen only learns whether a key is stored.
 */
import type { AssistantSettings, AssistantUsage, ModelProviderKind } from '@mdxnew/api-contract';
import type { Db } from '../../platform/db/index.ts';
import type { Database } from '../../platform/db/schema.ts';
import { invalid } from '../../platform/http/errors.ts';
import { validateOutboundUrl } from '../../platform/http/safe-url.ts';
import { newId } from '../../platform/ids.ts';
import type { createSecretBox } from '../../platform/secrets.ts';

/** The database spells this one with an underscore; the API uses a dash. */
const toRow = (kind: ModelProviderKind): Database['model_provider']['kind'] =>
  kind === 'openai-compatible' ? 'openai_compatible' : kind;
const fromRow = (kind: string): ModelProviderKind =>
  kind === 'openai_compatible' ? 'openai-compatible' : (kind as ModelProviderKind);

/** Prices are per million tokens, in millionths of a currency unit. */
const DEFAULT_PRICES: Record<ModelProviderKind, { input: number; output: number }> = {
  anthropic: { input: 3_000_000, output: 15_000_000 },
  openai: { input: 2_500_000, output: 10_000_000 },
  google: { input: 1_250_000, output: 10_000_000 },
  'openai-compatible': { input: 0, output: 0 },
};

export interface SaveInput {
  enabled?: boolean;
  provider?: ModelProviderKind;
  model?: string;
  baseUrl?: string | null;
  /** A new key. An empty string removes the stored one; leaving it out keeps it. */
  apiKey?: string;
  storeConversations?: boolean;
  monthlyCapMicros?: number | null;
  inputPriceMicros?: number;
  outputPriceMicros?: number;
}

export interface UsageEntry {
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
  outcome: 'answered' | 'abstained' | 'error';
}

export function createAssistantSettings(
  db: Db,
  secrets: ReturnType<typeof createSecretBox>,
  options: { allowLocal?: boolean } = {},
) {
  const select = () => db.selectFrom('model_provider').selectAll();

  async function storedKey(secretId: string | null): Promise<string | null> {
    if (!secretId) return null;
    const row = await db.selectFrom('secret').selectAll().where('id', '=', secretId).executeTakeFirst();
    return row ? secrets.decrypt(row.ciphertext) : null;
  }

  function present(row: Database['model_provider']): AssistantSettings {
    return {
      enabled: row.enabled === 1,
      provider: fromRow(row.kind),
      model: row.model,
      baseUrl: row.base_url,
      hasKey: row.secret_id !== null,
      storeConversations: row.store_conversations === 1,
      monthlyCapMicros: row.monthly_cap_micros,
      inputPriceMicros: row.input_price_micros,
      outputPriceMicros: row.output_price_micros,
      updatedAt: row.updated_at,
    };
  }

  async function get(projectId: string): Promise<AssistantSettings | null> {
    const row = await select().where('project_id', '=', projectId).executeTakeFirst();
    return row ? present(row) : null;
  }

  /** The key, decrypted, for the one place that calls a model. */
  async function key(projectId: string): Promise<string | null> {
    const row = await select().where('project_id', '=', projectId).executeTakeFirst();
    return row ? storedKey(row.secret_id) : null;
  }

  async function save(projectId: string, input: SaveInput): Promise<AssistantSettings> {
    const previous = await select().where('project_id', '=', projectId).executeTakeFirst();
    const provider = input.provider ?? (previous ? fromRow(previous.kind) : 'anthropic');
    const prices = DEFAULT_PRICES[provider];
    const now = Date.now();

    let secretId = previous?.secret_id ?? null;
    if (input.apiKey !== undefined) {
      if (input.apiKey.trim()) {
        const ciphertext = secrets.encrypt(input.apiKey.trim());
        if (secretId) {
          await db.updateTable('secret').set({ ciphertext }).where('id', '=', secretId).execute();
        } else {
          secretId = newId();
          await db
            .insertInto('secret')
            .values({
              id: secretId,
              project_id: projectId,
              purpose: 'model-key',
              ciphertext,
              created_at: now,
            })
            .execute();
        }
      } else {
        if (secretId) await db.deleteFrom('secret').where('id', '=', secretId).execute();
        secretId = null;
      }
    }

    const model = input.model?.trim() || previous?.model || '';
    if (!model) throw invalid('Enter the model name your provider gave you.', { field: 'model' });

    const rawBaseUrl = input.baseUrl === undefined ? (previous?.base_url ?? null) : input.baseUrl || null;
    const validatedBaseUrl = rawBaseUrl
      ? validateOutboundUrl(rawBaseUrl, {
          allowPrivate: provider === 'openai-compatible' && Boolean(options.allowLocal),
          field: 'baseUrl',
        })
      : null;

    const values = {
      kind: toRow(provider),
      base_url: validatedBaseUrl,
      model,
      secret_id: secretId,
      enabled: (input.enabled ?? previous?.enabled === 1) ? 1 : 0,
      store_conversations: (input.storeConversations ?? previous?.store_conversations === 1) ? 1 : 0,
      monthly_cap_micros:
        input.monthlyCapMicros === undefined
          ? (previous?.monthly_cap_micros ?? null)
          : input.monthlyCapMicros,
      input_price_micros: input.inputPriceMicros ?? previous?.input_price_micros ?? prices.input,
      output_price_micros: input.outputPriceMicros ?? previous?.output_price_micros ?? prices.output,
      updated_at: now,
    };

    if (previous) {
      await db.updateTable('model_provider').set(values).where('project_id', '=', projectId).execute();
    } else {
      await db
        .insertInto('model_provider')
        .values({ project_id: projectId, ...values })
        .execute();
    }
    return (await get(projectId))!;
  }

  async function remove(projectId: string): Promise<void> {
    const row = await select().where('project_id', '=', projectId).executeTakeFirst();
    if (!row) return;
    await db.deleteFrom('model_provider').where('project_id', '=', projectId).execute();
    if (row.secret_id) await db.deleteFrom('secret').where('id', '=', row.secret_id).execute();
  }

  /** The first moment of the current month, in local time, so a cap resets on the 1st. */
  function monthStart(now = Date.now()): number {
    const date = new Date(now);
    return new Date(date.getFullYear(), date.getMonth(), 1).getTime();
  }

  async function usage(projectId: string, now = Date.now()): Promise<AssistantUsage> {
    const start = monthStart(now);
    const rows = await db
      .selectFrom('usage_ledger')
      .select(['input_tokens', 'output_tokens', 'cost_micros'])
      .where('project_id', '=', projectId)
      .where('created_at', '>=', start)
      .execute();
    const settings = await get(projectId);
    const costMicros = rows.reduce((sum, row) => sum + row.cost_micros, 0);
    const capMicros = settings?.monthlyCapMicros ?? null;
    const date = new Date(now);
    return {
      month: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
      questions: rows.length,
      inputTokens: rows.reduce((sum, row) => sum + row.input_tokens, 0),
      outputTokens: rows.reduce((sum, row) => sum + row.output_tokens, 0),
      costMicros,
      capMicros,
      share: capMicros ? Math.min(1, costMicros / capMicros) : null,
    };
  }

  async function record(projectId: string, entry: UsageEntry): Promise<void> {
    await db
      .insertInto('usage_ledger')
      .values({
        id: newId(),
        project_id: projectId,
        input_tokens: entry.inputTokens,
        output_tokens: entry.outputTokens,
        cost_micros: entry.costMicros,
        outcome: entry.outcome,
        created_at: Date.now(),
      })
      .execute();
  }

  return { get, key, save, remove, usage, record, monthStart };
}

export type AssistantSettingsStore = ReturnType<typeof createAssistantSettings>;
