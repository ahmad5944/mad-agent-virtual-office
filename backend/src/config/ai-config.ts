export function getAiProviderConfig() {
  return {
    baseUrl: (process.env.AI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/+$/, ""),
    model: process.env.AI_MODEL?.trim() || "gpt-4.1-mini",
    apiKey: process.env.OPENAI_API_KEY?.trim() || "",
  };
}
