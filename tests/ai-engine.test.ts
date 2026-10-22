import { beforeEach, it, expect, vi } from "vitest";
import {
  AiEngine,
  selectProviders,
  attemptId,
  type AiProvider,
  type AiPersistence,
  type Reservation,
} from "../server/ai-engine";
import { encryptToken } from "../server/crypto";
import { readFile } from "node:fs/promises";
import {
  cleanKeywords,
  backendTerms,
  type ProductFacts,
} from "../src/domain/research";
const facts: ProductFacts = {
  title: "Red geometric poster",
  description: "Seller supplied red artwork",
  bullets: [],
  attributes: {},
  category: "Posters",
  marketplace: "IN",
  competitorInfo: "",
};
const output = {
  keywords: [
    {
      phrase: "red poster",
      kind: "primary",
      intent: "Find red wall art",
      cluster: "Color",
      explanation: "Matches the product",
      facts: ["Red"],
      relevant: true,
    },
  ],
  notes: [],
};
const provider = (id: "nvidia" | "groq"): AiProvider => ({
  id,
  ciphertext: encryptToken("synthetic-key", "ab".repeat(32)),
  keyId: id,
  updatedAt: "v1",
  settings: {
    enabled: true,
    model: id === "groq" ? "qwen/qwen3.8-27b" : "exact/text",
    tasks: ["keywords", "vision"],
    priority: 0,
    dailyTokenLimit: 100000,
    maxRequestTokens: 4096,
    estimatedInputPricePerMillion: 0.8,
    estimatedOutputPricePerMillion: 4,
    currency: "USD",
    pricingSource: "synthetic test price",
  },
});
class MemoryAi implements AiPersistence {
  providers = [provider("nvidia"), provider("groq")];
  reservations = new Map<string, Reservation>();
  calls: string[] = [];
  async call<T>(name: string, a: Record<string, unknown>): Promise<T> {
    this.calls.push(name);
    if (name === "ai_configuration")
      return {
        policy: { enabled: true },
        limits: {},
        providers: this.providers,
      } as T;
    const id = String(a.p_id);
    if (name === "ai_reserve") {
      const r = this.reservations.get(id);
      if (r) return r as T;
      this.reservations.set(id, { kind: "reserved", requestId: id });
      return { kind: "created", requestId: id } as T;
    }
    if (name === "ai_mark_sent") {
      this.reservations.set(id, { kind: "sending", requestId: id });
      return true as T;
    }
    if (name === "ai_finish") {
      this.reservations.set(id, {
        kind: a.p_ambiguous
          ? "uncertain"
          : a.p_status === "succeeded"
            ? "succeeded"
            : "failed",
        requestId: id,
        result: a.p_result,
        category: a.p_category ? String(a.p_category) : undefined,
      } as Reservation);
      return null as T;
    }
    throw Error(name);
  }
}
beforeEach(() => {
  process.env.TOKEN_ENCRYPTION_KEY = "ab".repeat(32);
});
it("discards private draft-assistance results while retaining usage and refusing automatic replay", async () => {
  const store = new MemoryAi();
  store.providers[0].settings.tasks.push("listing_copy");
  let posts = 0;
  const answer = {
    title: "Red poster",
    bullets: ["Red geometric poster"],
    description: "Red artwork",
    evidence: ["Red"],
    uncertainties: [],
  };
  const engine = new AiEngine(store, async (url: unknown) => {
    if (String(url).endsWith("/models"))
      return Response.json({ data: [{ id: "exact/text" }] });
    posts++;
    return Response.json({
      choices: [
        { message: { content: JSON.stringify(answer) }, finish_reason: "stop" },
      ],
      usage: { prompt_tokens: 100, completion_tokens: 30 },
    });
  });
  const result = await engine.execute(
    "user",
    "tenant",
    "stateless",
    "listing_copy",
    facts,
    [],
    undefined,
    { stateless: true },
  );
  expect(result.result).toEqual(answer);
  expect([...store.reservations.values()][0].result).toEqual({
    discarded: true,
  });
  await expect(
    engine.execute(
      "user",
      "tenant",
      "stateless",
      "listing_copy",
      facts,
      [],
      undefined,
      { stateless: true },
    ),
  ).rejects.toThrow(/not retained/);
  expect(posts).toBe(1);
  await engine.execute(
    "user",
    "tenant",
    "stateless-new-explicit-request",
    "listing_copy",
    facts,
    [],
    undefined,
    { stateless: true },
  );
  expect(posts).toBe(2);
});
it("routes vision exclusively to the verified compatible model and respects provider priority", () => {
  expect(
    selectProviders(
      [provider("nvidia"), provider("groq")],
      "vision",
      100,
      100,
    ).map((p) => p.id),
  ).toEqual(["groq"]);
  const p = provider("groq");
  p.settings.model = "text-only";
  expect(selectProviders([p], "vision", 100, 100)).toEqual([]);
  expect(attemptId("root", "nvidia")).toBe(attemptId("root", "nvidia"));
  expect(attemptId("root", "nvidia")).not.toBe(attemptId("root", "groq"));
});
it.each(["listing_copy", "analysis", "assistant"] as const)(
  "routes bounded %s tasks through the same quotas and structured validation",
  async (task) => {
    const store = new MemoryAi();
    store.providers[0].settings.tasks.push(task);
    const result =
      task === "listing_copy"
        ? {
            title: "Red poster",
            bullets: ["Red geometric poster"],
            description: "Supplied red artwork",
            evidence: ["Red"],
            uncertainties: [],
          }
        : task === "analysis"
          ? {
              summary: "Red geometric poster",
              findings: ["Supplied red color"],
              evidence: ["Red"],
              uncertainties: [],
            }
          : {
              answer: "Red geometric artwork",
              evidence: ["Red"],
              uncertainties: [],
            };
    const response = await new AiEngine(store, async (url: unknown) =>
      String(url).endsWith("/models")
        ? Response.json({ data: [{ id: "exact/text" }] })
        : Response.json({
            choices: [
              {
                message: { content: JSON.stringify(result) },
                finish_reason: "stop",
              },
            ],
          }),
    ).execute("user", "tenant", task, task, facts);
    expect(response.result).toEqual(result);
    expect(store.calls).toContain("ai_reserve");
  },
);
it("reuses completed idempotent results without another model or inference call", async () => {
  const store = new MemoryAi(),
    send = vi.fn(async (url: unknown) =>
      String(url).endsWith("/models")
        ? Response.json({ data: [{ id: "exact/text" }] })
        : Response.json({
            choices: [
              {
                message: { content: JSON.stringify(output) },
                finish_reason: "stop",
              },
            ],
            usage: { prompt_tokens: 100, completion_tokens: 50 },
          }),
    );
  const engine = new AiEngine(store, send as typeof fetch);
  await engine.execute("user", "tenant", "root", "keywords", facts);
  const second = await engine.execute(
    "user",
    "tenant",
    "root",
    "keywords",
    facts,
  );
  expect(second.cached).toBe(true);
  expect(send).toHaveBeenCalledTimes(2);
  expect(store.calls.indexOf("ai_reserve")).toBeLessThan(
    store.calls.indexOf("ai_mark_sent"),
  );
});
it("does not fall back or resend after an uncertain transport outcome", async () => {
  const store = new MemoryAi();
  let posts = 0;
  const send = async (url: unknown) => {
    if (String(url).endsWith("/models"))
      return Response.json({ data: [{ id: "exact/text" }] });
    posts++;
    throw Error("timeout");
  };
  const engine = new AiEngine(store, send as typeof fetch);
  await expect(
    engine.execute("user", "tenant", "root", "keywords", facts),
  ).rejects.toThrow(/definitive/);
  await expect(
    engine.execute("user", "tenant", "root", "keywords", facts),
  ).rejects.toThrow(/not resent/);
  expect(posts).toBe(1);
});
it("falls back only after definitive rejection to a task-compatible configured model", async () => {
  const store = new MemoryAi();
  let posts = 0;
  const send = async (url: unknown) => {
    if (String(url).endsWith("/models"))
      return Response.json({
        data: [
          {
            id: String(url).includes("nvidia")
              ? "exact/text"
              : "qwen/qwen3.8-27b",
          },
        ],
      });
    posts++;
    return String(url).includes("nvidia")
      ? Response.json({ error: { message: "Rate limited" } }, { status: 429 })
      : Response.json({
          choices: [
            {
              message: { content: JSON.stringify(output) },
              finish_reason: "stop",
            },
          ],
        });
  };
  const result = await new AiEngine(store, send as typeof fetch).execute(
    "user",
    "tenant",
    "root",
    "keywords",
    facts,
  );
  expect(result.provider).toBe("groq");
  expect(posts).toBe(2);
});
it("fails closed before network calls when quotas deny reservation or prices are unknown", async () => {
  const store = new MemoryAi();
  store.call = async () => {
    throw Error("quota exceeded");
  };
  const send = vi.fn();
  await expect(
    new AiEngine(store, send).execute(
      "user",
      "tenant",
      "root",
      "keywords",
      facts,
    ),
  ).rejects.toThrow(/quota/);
  expect(send).not.toHaveBeenCalled();
  const unknown = new MemoryAi();
  unknown.providers.forEach(
    (p) => (p.settings.estimatedInputPricePerMillion = null),
  );
  await expect(
    new AiEngine(unknown, send).execute(
      "user",
      "tenant",
      "root",
      "keywords",
      facts,
    ),
  ).rejects.toThrow(/pricing/);
  expect(send).not.toHaveBeenCalled();
});
it("rejects fabricated metrics, unsupported evidence and duplicate or irrelevant phrases", () => {
  expect(() => cleanKeywords({ ...output, volume: 1000 }, facts)).toThrow();
  const cleaned = cleanKeywords(
    {
      ...output,
      keywords: [
        output.keywords[0],
        { ...output.keywords[0], phrase: " RED  POSTER " },
        { ...output.keywords[0], phrase: "silk poster", facts: ["silk"] },
        { ...output.keywords[0], phrase: "football", relevant: false },
      ],
    },
    facts,
  );
  expect(cleaned.keywords.map((k) => k.phrase)).toEqual(["red poster"]);
  expect(
    new TextEncoder().encode(backendTerms(["red poster", "red wall art"]))
      .length,
  ).toBeLessThanOrEqual(200);
});
it("validates structured output without retries after malformed JSON", async () => {
  const store = new MemoryAi();
  let posts = 0;
  const send = async (url: unknown) => {
    if (String(url).endsWith("/models"))
      return Response.json({ data: [{ id: "exact/text" }] });
    posts++;
    return Response.json({
      choices: [{ message: { content: "not JSON" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 1, completion_tokens: 2 },
    });
  };
  await expect(
    new AiEngine(store, send as typeof fetch).execute(
      "user",
      "tenant",
      "root",
      "keywords",
      facts,
    ),
  ).rejects.toThrow(/invalid structured/);
  expect(posts).toBe(1);
});
it("validates real image-result structures and a minimal unambiguous diagnostic protocol", async () => {
  const store = new MemoryAi(),
    image =
      "data:image/png;base64," +
      (await readFile("server/fixtures/ai-red-square.png")).toString("base64");
  const transport = async (url: unknown, init?: RequestInit) => {
    if (String(url).endsWith("/models"))
      return Response.json({ data: [{ id: "qwen/qwen3.8-27b" }] });
    const body = JSON.parse(String(init?.body));
    const serialized = JSON.stringify(body.messages);
    expect(serialized).not.toContain("Diagnostic test:");
    expect(body.reasoning_effort).toBe("none");
    return Response.json({
      choices: [
        {
          message: { content: JSON.stringify({ color: "red" }) },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 100, completion_tokens: 6 },
    });
  };
  const r = await new AiEngine(store, transport as typeof fetch).execute(
    "user",
    null,
    "diagnostic",
    "test_vision",
    facts,
    [image],
    "groq",
  );
  expect(r.result).toEqual({ color: "red" });
  const vision = new MemoryAi();
  const result = await new AiEngine(vision, async (url: unknown) =>
    String(url).endsWith("/models")
      ? Response.json({ data: [{ id: "qwen/qwen3.8-27b" }] })
      : Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  observations: [
                    {
                      type: "color",
                      value: "red",
                      confidence: "medium",
                      uncertainty: "Only visible color is established",
                    },
                  ],
                  notes: [],
                }),
              },
              finish_reason: "stop",
            },
          ],
        }),
  ).execute("user", "tenant", "vision", "vision", facts, [image]);
  expect(
    (result.result as { observations: unknown[] }).observations,
  ).toHaveLength(1);
});
