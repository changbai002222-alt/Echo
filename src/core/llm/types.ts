import type { ExtractedCorpusResult } from "@/db/types";

export interface LLMChatRequest {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
}

export interface LLMProvider {
  readonly kind: "mock" | "openai_compatible";
  readonly modelName: string;
  generateText(req: LLMChatRequest): Promise<string>;
  extractCorpus(rawText: string): Promise<ExtractedCorpusResult>;
  checkSafety(text: string, customForbiddenTopics: string[]): Promise<{ safe: boolean; reason?: string }>;
}
