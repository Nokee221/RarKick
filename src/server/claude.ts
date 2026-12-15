/* eslint-disable @typescript-eslint/no-explicit-any -- JSON schemas are plain objects. */
import "server-only";

import Anthropic from "@anthropic-ai/sdk";

export const AI_MODEL = "claude-opus-5-5";
/** Cheaper model the question job can use instead (decision pending, Phase 4). */
export const AI_MODEL_SONNET = "claude-sonnet-5-5";

/** $ per million tokens (input, output), to report what a job cost. */
export const AI_PRICES: Record<string, { input: number; output: number }> = {
  [AI_MODEL]: { input: 4, output: 20 },
  [AI_MODEL_SONNET]: { input: 2, output: 10 },
};

export interface AskResult {
  /** Parsed JSON reply, or null on a refusal, a cut-off reply or invalid JSON. */
  json: unknown;
  inputTokens: number;
  outputTokens: number;
}

/**
 * One request with a JSON-schema reply (structured outputs). Used only by
 * background jobs, never inside a player's request.
 */
export async function askJson(
  client: Anthropic,
  args: { system: string; message: string; schema: object; effort: "low" | "medium" | "high"; maxTokens?: number; model?: string },
): Promise<AskResult> {
  const stream = client.beta.messages.stream({
    model: args.model ?? AI_MODEL,
    max_tokens: args.maxTokens ?? 32000,
    // On a refusal the API retries the same request on a fallback model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: args.effort, format: { type: "json_schema", schema: args.schema as any } },
    system: args.system,
    messages: [{ role: "user", content: args.message }],
  });
  const response = await stream.finalMessage();
  const usage = { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens };
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return { json: null, ...usage };
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") return { json: null, ...usage };
  try {
    return { json: JSON.parse(text.text), ...usage };
  } catch {
    return { json: null, ...usage };
  }
}
