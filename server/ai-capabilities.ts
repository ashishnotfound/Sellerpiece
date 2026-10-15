// Reviewed capability entries are independent of credentials and replaceable when Preview models retire.
// Unknown models fail closed for vision until a new entry and acceptance tests are reviewed.
export const MODEL_CAPABILITIES: Record<
  string,
  {
    vision: boolean;
    jsonMode: boolean;
    contextTokens: number;
    imageTokens: number;
    preview: boolean;
    source: string;
  }
> = {
  "groq:qwen/qwen3.8-27b": {
    vision: true,
    jsonMode: true,
    contextTokens: 131072,
    imageTokens: 2048,
    preview: true,
    source: "https://console.groq.com/docs/model/qwen/qwen3.8-27b",
  },
};
export const modelCapabilities = (provider: string, model: string) =>
  MODEL_CAPABILITIES[provider + ":" + model] ?? {
    vision: false,
    jsonMode: false,
    contextTokens: 8192,
    imageTokens: 0,
    preview: false,
    source: "",
  };
