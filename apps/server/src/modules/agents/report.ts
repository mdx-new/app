/**
 * What agents read through the remote MCP server, written down as it happens.
 *
 * The point is the question a documentation owner asks: which agents read which pages,
 * what did they ask, and where did they fail? A row therefore holds the tool, the caller
 * as a kind (or an agent token id), the routes the call actually returned, the redacted
 * words it asked, whether it failed, and the time.
 *
 * Two rules shape it. Nothing may identify a reader beyond their kind: no address, no
 * email, and no question text beyond what `redact` leaves. And the record may never get
 * in the way: a failed insert is reported and the tool call carries on.
 *
 * The rows are a log, not a record that must be kept: anything older than 90 days is
 * pruned, at most once an hour, when a new call is written.
 */
import type { AgentReport, AgentReportCall, AgentReportPage, AgentReportTool } from '@mdxnew/api-contract';
import type { DocsSource } from '@mdxnew/mcp';
import { sql } from 'kysely';
import type { Db } from '../../platform/db/index.ts';
import { newId } from '../../platform/ids.ts';
import { redact } from '../assistant/index.ts';

export type AgentCaller = AgentReportCall['caller'];

/** Who is calling, and for which project. */
export interface CallerInfo {
  projectId: string;
  caller: AgentCaller;
  /** The agent token id, when an agent token was used. */
  tokenId: string | null;
}

/** A source that writes down what it is asked, and the hook that ends a request. */
export interface WatchedSource {
  source: DocsSource;
  /**
   * Called when the answer has been sent. Writes a versions lookup as a call of its own,
   * but only when nothing else already did: listing pages looks the versions up first,
   * and that must stay one row, not two.
   */
  finish(): Promise<void>;
}

const KEEP_DAYS = 90;
const KEEP_MS = KEEP_DAYS * 86_400_000;
/** Pruning is cheap, but not free: at most once an hour for the whole process. */
const PRUNE_EVERY_MS = 3_600_000;
/** The most routes kept for one call, and the longest question. */
const MAX_PAGES = 20;
const MAX_QUESTION = 200;
/** How many recent calls the report counts pages over. The rest of the window is totals only. */
const PAGE_SAMPLE = 2000;

export function createAgentReport(db: Db, options: { onError?: (error: unknown) => void } = {}) {
  const onError = options.onError ?? (() => {});
  let pruneAt = 0;

  async function insert(
    who: CallerInfo,
    call: { tool: string; pages: string[]; question: string | null; failed: boolean },
  ): Promise<void> {
    const at = Date.now();
    try {
      await db
        .insertInto('agent_call')
        .values({
          id: newId(),
          project_id: who.projectId,
          tool: call.tool,
          caller: who.caller,
          token_id: who.tokenId,
          pages: JSON.stringify(call.pages.slice(0, MAX_PAGES)),
          question: call.question ? call.question.slice(0, MAX_QUESTION) : null,
          failed: call.failed ? 1 : 0,
          created_at: at,
        })
        .execute();
      if (at >= pruneAt) {
        pruneAt = at + PRUNE_EVERY_MS;
        await db
          .deleteFrom('agent_call')
          .where('created_at', '<', at - KEEP_MS)
          .execute();
      }
    } catch (error) {
      // A lost line of the record is better than a broken tool call.
      onError(error);
    }
  }

  /**
   * The same source, recording each call. One is made per request, because the caller
   * must be bound to it: a handler shared between requests could not tell them apart.
   */
  function watching(source: DocsSource, who: CallerInfo): WatchedSource {
    let versions = false;
    let wrote = false;

    const note = async (call: {
      tool: string;
      pages: string[];
      question: string | null;
      failed: boolean;
    }) => {
      wrote = true;
      await insert(who, call);
    };
    const routes = (items: { route: string }[]) => [...new Set(items.map((item) => item.route))];
    const asked = (text: string) => redact(text.trim());

    return {
      source: {
        name: source.name,
        origin: source.origin,

        async versions() {
          versions = true;
          try {
            return await source.versions();
          } catch (error) {
            versions = false;
            await note({ tool: 'list_versions', pages: [], question: null, failed: true });
            throw error;
          }
        },

        async list(options) {
          try {
            const entries = await source.list(options);
            await note({ tool: 'list_pages', pages: [], question: null, failed: false });
            return entries;
          } catch (error) {
            await note({ tool: 'list_pages', pages: [], question: null, failed: true });
            throw error;
          }
        },

        async read(route, options) {
          try {
            const page = await source.read(route, options);
            // A page this reader may not open comes back empty, so its route is not
            // recorded as read: only the attempted route, as the question.
            await note({
              tool: 'read_page',
              pages: page ? [page.route] : [],
              question: page ? null : route,
              failed: !page,
            });
            return page;
          } catch (error) {
            await note({ tool: 'read_page', pages: [], question: route, failed: true });
            throw error;
          }
        },

        async search(query, options) {
          try {
            const hits = await source.search(query, options);
            await note({ tool: 'search_docs', pages: routes(hits), question: asked(query), failed: false });
            return hits;
          } catch (error) {
            await note({ tool: 'search_docs', pages: [], question: asked(query), failed: true });
            throw error;
          }
        },

        async grep(pattern, options) {
          try {
            const matches = await source.grep(pattern, options);
            await note({
              tool: 'grep_docs',
              pages: routes(matches),
              question: asked(pattern),
              failed: false,
            });
            return matches;
          } catch (error) {
            await note({ tool: 'grep_docs', pages: [], question: asked(pattern), failed: true });
            throw error;
          }
        },
      },

      async finish() {
        if (versions && !wrote)
          await note({ tool: 'list_versions', pages: [], question: null, failed: false });
      },
    };
  }

  /** The totals by tool, the most-read pages, and the recent failures or questions. */
  async function summary(
    projectId: string,
    options: { days?: number; limit?: number } = {},
  ): Promise<AgentReport> {
    const days = Math.min(Math.max(options.days ?? 30, 1), KEEP_DAYS);
    const limit = Math.min(Math.max(options.limit ?? 10, 1), 50);
    const since = Date.now() - days * 86_400_000;

    const counted = await db
      .selectFrom('agent_call')
      .select((eb) => [
        'tool',
        eb.fn.countAll<number>().as('calls'),
        sql<number>`coalesce(sum(failed), 0)`.as('failed'),
      ])
      .where('project_id', '=', projectId)
      .where('created_at', '>=', since)
      .groupBy('tool')
      .execute();
    const totals: AgentReportTool[] = counted
      .map((row) => ({ tool: row.tool, calls: Number(row.calls), failed: Number(row.failed) }))
      .sort((a, b) => b.calls - a.calls);

    // Counting pages needs one row per route, which a JSON column cannot group in both
    // databases, so the newest calls are counted here. The window's totals above are
    // exact; the page list is a sample of the busiest recent calls.
    const sampled = await db
      .selectFrom('agent_call')
      .select('pages')
      .where('project_id', '=', projectId)
      .where('created_at', '>=', since)
      .where('pages', '<>', '[]')
      .orderBy('created_at', 'desc')
      .limit(PAGE_SAMPLE)
      .execute();
    const reads = new Map<string, number>();
    for (const row of sampled) {
      for (const route of parsePages(row.pages)) reads.set(route, (reads.get(route) ?? 0) + 1);
    }
    const pages: AgentReportPage[] = [...reads]
      .map(([route, count]) => ({ route, reads: count }))
      .sort((a, b) => b.reads - a.reads)
      .slice(0, 10);

    const recent = await db
      .selectFrom('agent_call')
      .selectAll()
      .where('project_id', '=', projectId)
      .where((eb) => eb.or([eb('failed', '=', 1), eb('question', 'is not', null)]))
      .orderBy('created_at', 'desc')
      .limit(limit)
      .execute();

    return {
      since,
      calls: totals.reduce((sum, row) => sum + row.calls, 0),
      totals,
      pages,
      recent: recent.map((row) => ({
        id: row.id,
        tool: row.tool,
        caller: row.caller,
        tokenId: row.token_id,
        pages: parsePages(row.pages),
        question: row.question,
        failed: row.failed === 1,
        createdAt: row.created_at,
      })),
    };
  }

  return { watching, summary };
}

/** A pages column that cannot be read is treated as no pages, never as a failed report. */
function parsePages(text: string): string[] {
  try {
    const parsed = JSON.parse(text) as unknown;
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

export type AgentReportStore = ReturnType<typeof createAgentReport>;
