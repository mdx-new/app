/**
 * Talking to a model, and letting it use tools, without depending on any model company's
 * library. The server, the command line and the tests all use this one small surface.
 */
export {
  type AgentEvent,
  type AgentInput,
  type AgentLimits,
  type AgentOptions,
  type AgentOutcome,
  DEFAULT_AGENT_LIMITS,
  runAgent,
} from './agent.ts';
export {
  type AssistantEvent,
  type AssistantInput,
  type AssistantLimits,
  type AssistantOptions,
  type AssistantOutcome,
  DEFAULT_LIMITS,
  runAssistant,
} from './assistant.ts';
export {
  estimateTokens,
  failure,
  ModelError,
  type ModelEvent,
  type ModelMessage,
  type ModelPort,
  type ModelRequest,
  sseData,
  type ToolCall,
  type ToolDefinition,
} from './model.ts';
export {
  abstainMessage,
  answerPrompt,
  checkCitations,
  chooseSources,
  planPrompt,
  type SiteIdentity,
  type SourceDoc,
  sanitizeAnswer,
  systemPrompt,
} from './prompt.ts';
export {
  anthropicProvider,
  createProvider,
  googleProvider,
  openaiProvider,
  type ProviderConfig,
  type ProviderKind,
  type ProviderOptions,
  scriptedProvider,
} from './providers.ts';
export {
  type AgentTool,
  type ToolContext,
  type ToolOptions,
  type ToolResult,
  type Toolset,
  tool,
  toolset,
} from './tools.ts';
