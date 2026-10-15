import { it, expect, vi } from "vitest";
import {
  completeChat,
  verifyModel,
  ProviderFailure,
  sanitizeProviderMessage,
} from "../server/ai-provider";
const config = {
  id: "groq" as const,
  model: "qwen/qwen3.8-27b",
  key: "synthetic-private-key",
  maxOutputTokens: 64,
};
it("sends exact configured model to fixed endpoint and validates real usage", async () => {
  const send = vi.fn(async () =>
    Response.json({
      model: config.model,
      choices: [{ message: { content: '{"ok":true}' }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    }),
  );
  const r = await completeChat(
    config,
    [{ role: "user", content: "Return JSON" }],
    send as typeof fetch,
  );
  expect(r.text).toBe('{"ok":true}');
  expect(r.inputTokens).toBe(10);
  expect(r.outputTokens).toBe(5);
  expect((send.mock.calls[0] as unknown as [string, RequestInit])[0]).toBe(
    "https://api.groq.com/openai/v1/chat/completions",
  );
  expect(
    JSON.parse(
      (send.mock.calls[0] as unknown as [string, RequestInit])[1]
        .body as string,
    ).model,
  ).toBe(config.model);
});
it("rejects missing model IDs without silently substituting another model", async () => {
  await expect(
    verifyModel(config, async () =>
      Response.json({ data: [{ id: "different/model" }] }),
    ),
  ).rejects.toMatchObject({ category: "model_unavailable", ambiguous: false });
});
it.each([401, 404, 429, 500])(
  "classifies HTTP %i and redacts provider messages",
  async (status) => {
    try {
      await completeChat(config, [{ role: "user", content: "x" }], async () =>
        Response.json(
          { error: { message: "bad " + config.key, code: "invalid_request" } },
          { status, headers: { "retry-after": "5" } },
        ),
      );
      throw Error("expected");
    } catch (e) {
      expect(e).toBeInstanceOf(ProviderFailure);
      const error = e as ProviderFailure;
      expect(error.message).not.toContain(config.key);
      expect(error.ambiguous).toBe(status >= 500);
      expect(error.retryAfter).toBe(5);
    }
  },
);
it("treats timeouts and malformed successful responses as uncertain without retrying", async () => {
  let count = 0;
  await expect(
    completeChat(config, [{ role: "user", content: "x" }], async () => {
      count++;
      throw Error("timeout");
    }),
  ).rejects.toMatchObject({ ambiguous: true, category: "transport_uncertain" });
  expect(count).toBe(1);
  await expect(
    completeChat(config, [{ role: "user", content: "x" }], async () =>
      Response.json({ unexpected: "shape" }),
    ),
  ).rejects.toMatchObject({ ambiguous: true });
});
it("does not fabricate token counts and limits error disclosure", async () => {
  const r = await completeChat(
    config,
    [{ role: "user", content: "x" }],
    async () =>
      Response.json({
        choices: [{ message: { content: "ok" }, finish_reason: "stop" }],
      }),
  );
  expect(r.inputTokens).toBeNull();
  expect(r.outputTokens).toBeNull();
  expect(
    sanitizeProviderMessage("Bearer abc123 user@example.com", config.key),
  ).not.toContain("abc123");
});
