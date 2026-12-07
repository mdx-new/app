/**
 * The tools an agent may use, and the rules for calling them.
 *
 * A tool is a name, a description, a schema and a function. The schema is written with zod
 * and turned into JSON Schema, so the model is told exactly what the arguments look like
 * and the same schema checks what comes back. A model that writes nonsense gets a sentence
 * explaining what was wrong instead of a crash, which is what lets it try again.
 *
 * `writes` marks the tools that change something. The run loop asks for approval before
 * those, so a caller can put a person in the way of an edit without touching the tool.
 */
import { z } from 'zod';
import type { ToolDefinition } from './model.ts';

export interface ToolContext {
  /** Aborted when the run is cancelled or runs out of time. */
  signal?: AbortSignal;
}

export interface ToolResult {
  /** What the model is told. Plain text, short enough to keep the conversation small. */
  text: string;
  /** True when the tool failed, so the model knows to try something else. */
  isError?: boolean;
}

export interface AgentTool {
  name: string;
  description: string;
  /** JSON Schema for the arguments. */
  parameters: Record<string, unknown>;
  /** True when the tool changes something and may need a person's approval. */
  writes: boolean;
  run(input: unknown, context: ToolContext): Promise<ToolResult>;
}

export interface ToolOptions<Shape extends z.ZodRawShape> {
  name: string;
  description: string;
  /** The arguments, described for the model. */
  parameters: Shape;
  writes?: boolean;
  run: (
    input: z.infer<z.ZodObject<Shape>>,
    context: ToolContext,
  ) => Promise<string | ToolResult> | string | ToolResult;
}

/** Builds a tool, checking its arguments before they reach the function. */
export function tool<Shape extends z.ZodRawShape>(options: ToolOptions<Shape>): AgentTool {
  const schema = z.object(options.parameters);
  const json = z.toJSONSchema(schema, { io: 'input' }) as Record<string, unknown>;
  // The draft marker and the strictness note are noise to a model and to some providers.
  delete json.$schema;
  return {
    name: options.name,
    description: options.description,
    parameters: json,
    writes: options.writes ?? false,
    async run(input, context) {
      const parsed = schema.safeParse(input ?? {});
      if (!parsed.success) {
        const problems = parsed.error.issues
          .map((issue) => `${issue.path.join('.') || 'arguments'}: ${issue.message}`)
          .join('; ');
        return { text: `Those arguments are not valid. ${problems}`, isError: true };
      }
      const result = await options.run(parsed.data, context);
      return typeof result === 'string' ? { text: result } : result;
    },
  };
}

/** A set of tools, with the lookup the run loop needs. */
export interface Toolset {
  tools: AgentTool[];
  /** What the model is told about them. */
  definitions: ToolDefinition[];
  find(name: string): AgentTool | undefined;
}

export function toolset(tools: AgentTool[]): Toolset {
  const byName = new Map(tools.map((entry) => [entry.name, entry]));
  return {
    tools,
    definitions: tools.map((entry) => ({
      name: entry.name,
      description: entry.description,
      parameters: entry.parameters,
    })),
    find: (name) => byName.get(name),
  };
}
