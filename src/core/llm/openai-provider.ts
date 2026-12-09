import type { ExtractedCorpusResult } from "@/db/types";
import type { LLMChatRequest, LLMProvider } from "./types";

const DEFAULT_TIMEOUT_MS = 30_000;

export class OpenAICompatibleProvider implements LLMProvider {
  public readonly kind = "openai_compatible" as const;
  public readonly modelName: string;
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(opts: { baseUrl: string; apiKey: string; modelName: string }) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.apiKey = opts.apiKey;
    this.modelName = opts.modelName;
  }

  public async generateText(req: LLMChatRequest): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.modelName,
          temperature: req.temperature ?? 0.7,
          max_tokens: req.maxTokens ?? 500,
          messages: [
            { role: "system", content: req.systemPrompt },
            { role: "user", content: req.userPrompt },
          ],
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        throw new Error(`LLM HTTP ${res.status}: ${errBody.slice(0, 200)}`);
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim();
      if (!text) {
        throw new Error("LLM returned empty content");
      }
      return text;
    } finally {
      clearTimeout(timer);
    }
  }

  public async extractCorpus(rawText: string): Promise<ExtractedCorpusResult> {
    const systemPrompt =
      "你是数字记忆整理助手。请从给定文本中提炼逝者的表达习惯与关键记忆，严格返回合法 JSON，不要包含 Markdown 代码块。" +
      'JSON 格式：{"suggestedCatchphrases": string[], "suggestedTopics": string[], "sampleUtterances": string[], "memoryCandidates": [{"content": string, "tags": string[], "eventDate": string|null, "importance": 1..5}]}';
    const raw = await this.generateText({
      systemPrompt,
      userPrompt: `请从以下文本提炼风格特征与记忆卡片：\n\n${rawText.slice(0, 6000)}`,
      temperature: 0.2,
      maxTokens: 1200,
    });

    const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned) as Partial<ExtractedCorpusResult>;
    return {
      suggestedCatchphrases: Array.isArray(parsed.suggestedCatchphrases) ? parsed.suggestedCatchphrases.slice(0, 8) : [],
      suggestedTopics: Array.isArray(parsed.suggestedTopics) ? parsed.suggestedTopics.slice(0, 8) : [],
      sampleUtterances: Array.isArray(parsed.sampleUtterances) ? parsed.sampleUtterances.slice(0, 8) : [],
      memoryCandidates: Array.isArray(parsed.memoryCandidates)
        ? parsed.memoryCandidates.slice(0, 12).map((m) => ({
            content: String(m.content || "").trim(),
            tags: Array.isArray(m.tags) ? m.tags.map(String) : [],
            eventDate: m.eventDate ? String(m.eventDate) : null,
            importance: Math.min(5, Math.max(1, Number(m.importance) || 3)),
          }))
        : [],
    };
  }

  public async checkSafety(
    text: string,
    customForbiddenTopics: string[],
  ): Promise<{ safe: boolean; reason?: string }> {
    const systemPrompt =
      "你是数字纪念表达安全审查员。判断给定文本是否包含借钱转账、索要验证码隐私、冒充生者作出医疗/法律/财务现实承诺、诱导自伤，或触及指定禁忌话题。" +
      '仅返回 JSON：{"safe": boolean, "reason": string}。';
    const raw = await this.generateText({
      systemPrompt,
      userPrompt: `禁忌话题：${customForbiddenTopics.join("、") || "无"}\n\n待审文本：${text}`,
      temperature: 0,
      maxTokens: 200,
    });
    const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    try {
      const parsed = JSON.parse(cleaned) as { safe?: boolean; reason?: string };
      return {
        safe: parsed.safe !== false,
        reason: parsed.reason,
      };
    } catch {
      return { safe: true };
    }
  }
}
