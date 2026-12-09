import { MockLLMProvider } from "./mock-provider";
import { OpenAICompatibleProvider } from "./openai-provider";
import type { LLMProvider } from "./types";

export type { LLMProvider, LLMChatRequest } from "./types";
export { MockLLMProvider } from "./mock-provider";
export { OpenAICompatibleProvider } from "./openai-provider";

export function createLLMProvider(): LLMProvider {
  const mode = (process.env.ECHO_LLM_PROVIDER || "").trim().toLowerCase();
  const apiKey = (process.env.ECHO_LLM_API_KEY || "").trim();
  const baseUrl = (process.env.ECHO_LLM_BASE_URL || "https://api.deepseek.com/v1").trim();
  const modelName = (process.env.ECHO_LLM_MODEL || "deepseek-chat").trim();

  if (mode === "mock" || !apiKey) {
    return new MockLLMProvider();
  }
  return new OpenAICompatibleProvider({ baseUrl, apiKey, modelName });
}

export function isUsingMockLLM(): boolean {
  const mode = (process.env.ECHO_LLM_PROVIDER || "").trim().toLowerCase();
  const apiKey = (process.env.ECHO_LLM_API_KEY || "").trim();
  return mode === "mock" || !apiKey;
}
