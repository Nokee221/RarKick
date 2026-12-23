/* eslint-disable @typescript-eslint/no-explicit-any -- JSON schemas are plain objects. */
import "server-only";

import Anthropic from "@anthropic-ai/sdk";

/** $ per million tokens. The API is used only for VAR verdicts; questions are not made through it. */
export interface AiModel {
  id: string;
  input: number;
  output: number;
  /** Whether the API can retry a refused request on another model. */
  fallback: boolean;
}

export const HAIKU: AiModel = { id: "claude-haiku-5-5", input: 0.1, output: 0.5, fallback: false };
export const SONNET: AiModel = { id: "claude-sonnet-5-6", input: 2, output: 10, fallback: true };

export interface AskArgs {
  model: AiModel;
  system: string;
  message: string;
  schema: object;
  maxTokens: number;
}

export interface AskResult {
  /** Parsed JSON reply, or null on a refusal, a cut-off reply or invalid JSON. */
  json: unknown;
  usd: number;
}

/** The most one request can cost: input counted generously (2 characters a token), output up to the limit. */
export function worstCost(a: AskArgs): number {
  const input = (a.system.length + a.message.length + JSON.stringify(a.schema).length) / 2 + 500;
  return (input * a.model.input + a.maxTokens * a.model.output) / 1e6;
}

/**
 * One request with a JSON-schema reply (structured outputs), without automatic
 * retries. Used only by background jobs, never inside a player's request.
 */
export async function askJson(client: Anthropic, a: AskArgs): Promise<AskResult> {
  const stream = client.beta.messages.stream(
    {
      model: a.model.id,
      max_tokens: a.maxTokens,
      ...(a.model.fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      output_config: { effort: "medium", format: { type: "json_schema", schema: a.schema as any } },
      system: a.system,
      messages: [{ role: "user", content: a.message }],
    },
    { maxRetries: 0, timeout: 60_000 },
  );
  const response = await stream.finalMessage();
  const usd = (response.usage.input_tokens * a.model.input + response.usage.output_tokens * a.model.output) / 1e6;
  const text = response.content.find((b) => b.type === "text");
  if (response.stop_reason !== "end_turn" || text?.type !== "text") return { json: null, usd };
  try {
    return { json: JSON.parse(text.text), usd };
  } catch {
    return { json: null, usd };
  }
}
