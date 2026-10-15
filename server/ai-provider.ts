import { z } from "zod";
export type ProviderId = "nvidia" | "groq";
export type ChatMessage = {
  role: "system" | "user";
  content:
    | string
    | (
        | { type: "text"; text: string }
        | { type: "image_url"; image_url: { url: string } }
      )[];
};
export type ChatConfig = {
  id: ProviderId;
  model: string;
  key: string;
  maxOutputTokens: number;
  timeoutMs?: number;
};
export class ProviderFailure extends Error {
  constructor(
    public category: string,
    public httpStatus: number,
    public ambiguous: boolean,
    message: string,
    public retryAfter = 0,
  ) {
    super(message);
  }
}
export function sanitizeProviderMessage(message: string, key: string) {
  return message
    .replaceAll(key, "[redacted]")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/(?:sk-|nvapi-|gsk_)[A-Za-z0-9_-]+/g, "[redacted]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/data:image[^\s"]+/gi, "[image]")
    .replace(/\p{Cc}/gu, " ")
    .slice(0, 240);
}
const root = (id: ProviderId) =>
  id === "groq"
    ? "https://api.groq.com/openai/v1"
    : "https://integrate.api.nvidia.com/v1";
async function boundedJson(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw Error("Empty response");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 131072) throw Error("Response exceeds size limit");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}
async function send(
  config: ChatConfig,
  path: string,
  body: unknown,
  transport: typeof fetch,
) {
  let response: Response;
  try {
    response = await transport(root(config.id) + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + config.key,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      signal: AbortSignal.timeout(
        Math.min(20000, Math.max(1, config.timeoutMs ?? 20000)),
      ),
    });
  } catch {
    throw new ProviderFailure(
      "transport_uncertain",
      0,
      true,
      "Provider request ended without a definitive response. It will not be sent again automatically.",
    );
  }
  let json: unknown;
  try {
    json = await boundedJson(response);
  } catch {
    throw new ProviderFailure(
      "invalid_response",
      response.status,
      response.ok || response.status >= 500,
      "Provider returned an unreadable or oversized response.",
    );
  }
  if (!response.ok) {
    const error = z
      .object({
        error: z.object({ message: z.string().optional() }).passthrough(),
      })
      .safeParse(json);
    const category =
      response.status === 429
        ? "rate_limited"
        : response.status === 401 || response.status === 403
          ? "authentication_failed"
          : response.status === 404
            ? "model_unavailable"
            : response.status >= 500
              ? "provider_uncertain"
              : "request_rejected";
    const retry = Math.min(
      3600,
      Math.max(0, Number(response.headers.get("retry-after") ?? 0) || 0),
    );
    throw new ProviderFailure(
      category,
      response.status,
      response.status >= 500,
      sanitizeProviderMessage(
        error.success ? (error.data.error.message ?? category) : category,
        config.key,
      ),
      retry,
    );
  }
  return json;
}
export async function verifyModel(
  config: ChatConfig,
  transport: typeof fetch = fetch,
) {
  const json = await send(config, "/models", null, transport);
  const result = z
    .object({ data: z.array(z.object({ id: z.string() })).max(5000) })
    .safeParse(json);
  if (!result.success)
    throw new ProviderFailure(
      "invalid_model_list",
      200,
      false,
      "Provider did not return a valid model directory.",
    );
  if (!result.data.data.some((m) => m.id === config.model))
    throw new ProviderFailure(
      "model_unavailable",
      404,
      false,
      "The exact saved model identifier is absent from the provider model directory. Update it explicitly in AI Providers.",
    );
  return { verified: true, model: config.model };
}
export async function completeChat(
  config: ChatConfig,
  messages: ChatMessage[],
  transport: typeof fetch = fetch,
) {
  const started = Date.now();
  const raw = await send(
    config,
    "/chat/completions",
    {
      model: config.model,
      messages,
      stream: false,
      ...(config.id === "groq"
        ? { max_completion_tokens: config.maxOutputTokens }
        : { max_tokens: config.maxOutputTokens }),
      ...(config.id === "groq" && config.model === "qwen/qwen3.8-27b"
        ? { reasoning_effort: "none", response_format: { type: "json_object" } }
        : {}),
    },
    transport,
  );
  const parsed = z
    .object({
      model: z.string().optional(),
      choices: z
        .array(
          z.object({
            message: z.object({
              content: z.string().min(1).max(100000),
              tool_calls: z.array(z.unknown()).optional(),
            }),
            finish_reason: z.string().nullable().optional(),
          }),
        )
        .min(1)
        .max(1),
      usage: z
        .object({
          prompt_tokens: z.number().int().nonnegative().optional(),
          completion_tokens: z.number().int().nonnegative().optional(),
          total_tokens: z.number().int().nonnegative().optional(),
        })
        .optional(),
    })
    .safeParse(raw);
  if (!parsed.success || parsed.data.choices[0].message.tool_calls?.length)
    throw new ProviderFailure(
      "invalid_response",
      200,
      true,
      "The provider response could not be validated. No automatic resend was made.",
    );
  const data = parsed.data;
  return {
    text: data.choices[0].message.content,
    finishReason: data.choices[0].finish_reason ?? null,
    inputTokens: data.usage?.prompt_tokens ?? null,
    outputTokens: data.usage?.completion_tokens ?? null,
    latencyMs: Date.now() - started,
    observedModel: data.model ?? null,
  };
}
