import type { ExtractedCorpusResult } from "@/db/types";
import type { LLMChatRequest, LLMProvider } from "./types";

function extractLineField(prompt: string, prefix: string): string {
  const regex = new RegExp(`^${prefix}[:：]\\s*(.+)$`, "m");
  return prompt.match(regex)?.[1]?.trim() ?? "";
}

export class MockLLMProvider implements LLMProvider {
  public readonly kind = "mock" as const;
  public readonly modelName = "echo-mock-v1";

  public async generateText(req: LLMChatRequest): Promise<string> {
    const name = extractLineField(req.systemPrompt, "称呼") || "老朋友";
    const catchphrase = extractLineField(req.systemPrompt, "口头禅")
      .split(/[、,，]/)
      .map((s) => s.trim())
      .filter(Boolean)[0];
    const memoryLine = req.userPrompt
      .split("\n")
      .find((line) => line.startsWith("- [记忆]"))
      ?.replace("- [记忆]", "")
      .trim();
    const commentLine = extractLineField(req.userPrompt, "亲友留言");
    const visitorName = extractLineField(req.userPrompt, "留言人") || "亲友";
    const topicHint = extractLineField(req.userPrompt, "触发主题");

    if (commentLine) {
      const prefix = catchphrase ? `${catchphrase}，` : "";
      const memSuffix = memoryLine ? `看到你提起这些，又想起以前的事：${memoryLine.slice(0, 48)}。` : "";
      return `${visitorName}你好呀，${prefix}谢谢你还记得来看我、跟我说说近况。${memSuffix}愿你今天也安稳顺心，有空常来坐坐。`;
    }

    if (memoryLine) {
      const prefix = catchphrase ? `${catchphrase}，` : "";
      return `${prefix}翻到旧日里的一点光景：${memoryLine}。时间走得再快，那些一起吃茶晒太阳的辰光，总还留在心头暖着。`;
    }

    const topicText = topicHint ? `想起「${topicHint}」这件事，` : "今天风挺柔和的，";
    const sign = catchphrase ? `（${catchphrase}）` : "";
    return `${topicText}顺手留一段回响给惦记我的人。照顾好自己，按时吃饭、别太熬夜。${sign} — ${name}`;
  }

  public async extractCorpus(rawText: string): Promise<ExtractedCorpusResult> {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 4);

    const memoryCandidates = lines.slice(0, 6).map((line, idx) => {
      const dateMatch = line.match(/(\d{2}-\d{2})/);
      const tags: string[] = [];
      if (/茶|咖啡|菜|饭|汤/.test(line)) tags.push("饮食日常");
      if (/家|女儿|儿子|爸|妈|老伴|朋友/.test(line)) tags.push("亲友羁绊");
      if (/雨|晴|山|花|猫|狗|书|歌/.test(line)) tags.push("生活偏好");
      if (tags.length === 0) tags.push("生前片段");
      return {
        content: line.slice(0, 140),
        tags,
        eventDate: dateMatch ? dateMatch[1] : null,
        importance: idx === 0 ? 5 : 3,
      };
    });

    const catchphrases: string[] = [];
    for (const candidate of ["慢点来别着急", "喝口热茶", "挺好的", "记得多穿点"]) {
      if (rawText.includes(candidate)) catchphrases.push(candidate);
    }

    const topics = Array.from(
      new Set(memoryCandidates.flatMap((m) => m.tags)),
    ).slice(0, 5);

    return {
      suggestedCatchphrases: catchphrases.length > 0 ? catchphrases : ["慢慢来，别着急"],
      suggestedTopics: topics.length > 0 ? topics : ["日常随笔"],
      sampleUtterances: lines.slice(0, 4).map((l) => l.slice(0, 90)),
      memoryCandidates,
    };
  }

  public async checkSafety(): Promise<{ safe: boolean; reason?: string }> {
    return { safe: true };
  }
}
