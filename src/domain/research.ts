import { z } from "zod";
export const productFacts = z
  .object({
    title: z.string().trim().min(1).max(500),
    description: z.string().max(5000).default(""),
    bullets: z.array(z.string().max(500)).max(10).default([]),
    attributes: z
      .record(z.string().max(80), z.string().max(300))
      .refine((v) => Object.keys(v).length <= 30)
      .default({}),
    category: z.string().max(160).default(""),
    marketplace: z.enum(["IN", "US"]),
    competitorInfo: z.string().max(2000).default(""),
  })
  .strict();
export type ProductFacts = z.infer<typeof productFacts>;
export const keywordSuggestion = z
  .object({
    phrase: z.string().trim().min(1).max(120),
    kind: z.enum(["primary", "secondary", "long_tail"]),
    intent: z.string().min(1).max(100),
    cluster: z.string().trim().min(1).max(100),
    explanation: z.string().max(500),
    facts: z.array(z.string().min(1).max(300)).min(1).max(5),
    relevant: z.boolean(),
  })
  .strict();
export const keywordOutput = z
  .object({
    keywords: z.array(keywordSuggestion).min(1).max(60),
    notes: z.array(z.string().max(300)).max(10),
  })
  .strict();
export const visionObservation = z
  .object({
    type: z.enum([
      "color",
      "visible_text",
      "subject",
      "style",
      "visible_feature",
    ]),
    value: z.string().min(1).max(200),
    confidence: z.enum(["low", "medium", "high"]),
    uncertainty: z.string().min(1).max(300),
  })
  .strict();
export const visionOutput = z
  .object({
    observations: z.array(visionObservation).max(30),
    notes: z.array(z.string().max(300)).max(10),
  })
  .strict();
export type KeywordOutput = z.infer<typeof keywordOutput>;
export type VisionOutput = z.infer<typeof visionOutput>;
export const normalizeKeyword = (value: string) =>
  value
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en-US");
export function cleanKeywords(
  value: unknown,
  facts: ProductFacts,
): KeywordOutput {
  const ownFacts={...facts,competitorInfo:''};
  const parsed = keywordOutput.parse(value),
    known = normalizeKeyword(JSON.stringify(ownFacts)),
    seen = new Set<string>();
  const keywords = parsed.keywords
    .filter((k) => {
      const n = normalizeKeyword(k.phrase);
      if (
        seen.has(n) ||
        !k.relevant ||
        !k.facts.every((f) => known.includes(normalizeKeyword(f)))
      )
        return false;
      seen.add(n);
      return true;
    })
    .map((k) => ({
      ...k,
      phrase: k.phrase.normalize("NFKC").trim().replace(/\s+/g, " "),
    }));
  if (!keywords.length)
    throw Error(
      "The AI response contained no suggestions supported by the supplied facts.",
    );
  return { keywords, notes: parsed.notes };
}
export function backendTerms(phrases: string[], maxBytes = 200) {
  const words = [
    ...new Set(
      phrases.flatMap((p) => normalizeKeyword(p).split(/\s+/)).filter(Boolean),
    ),
  ];
  let result = "";
  for (const word of words) {
    const next = result ? result + " " + word : word;
    if (new TextEncoder().encode(next).length <= maxBytes) result = next;
  }
  return result;
}
export const tagsSchema = z.array(z.string().trim().min(1).max(40)).max(20);
export type ResearchKeyword = {
  id: string;
  session_id: string | null;
  group_id: string | null;
  phrase: string;
  decision: "suggested" | "approved" | "rejected";
  kind: "primary" | "secondary" | "long_tail";
  intent: string;
  explanation: string;
  evidence: string[];
  tags: string[];
  updated_at: string;
};
export type ResearchProduct = {
  id: string;
  revision: number;
  name: string;
  marketplace: "IN" | "US";
  data: ProductFacts;
  tags: string[];
  archived: boolean;
  updated_at: string;
};
export type ResearchSession = {
  id: string;
  product_id: string | null;
  task: "keywords" | "vision";
  input_data: ProductFacts;
  result_data: KeywordOutput | VisionOutput;
  model: string;
  prompt_version: string;
  archived: boolean;
  updated_at: string;
};
