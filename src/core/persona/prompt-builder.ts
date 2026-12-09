import type {
  MemoryRecord,
  PersonaRecord,
  StyleCalibrationRecord,
} from "@/db/types";

export function buildGenerationPrompt(input: {
  persona: PersonaRecord;
  memories: MemoryRecord[];
  calibrations: StyleCalibrationRecord[];
  kind: "post" | "reply";
  topicHint?: string;
  incomingComment?: {
    authorName: string;
    body: string;
  };
}): { systemPrompt: string; userPrompt: string } {
  const { persona, memories, calibrations, kind, topicHint, incomingComment } = input;

  const fewShots = persona.style.sampleUtterances.slice(0, 5);
  const fewShotBlock =
    fewShots.length > 0
      ? fewShots.map((s, i) => `示例${i + 1}：${s}`).join("\n")
      : "（暂无历史原话示例，按性格设定温和自然地表达）";

  const calibrationBlock =
    calibrations.length > 0
      ? calibrations
          .slice(0, 3)
          .map((c, i) => `校准${i + 1}：\n  原稿：${c.originalText}\n  家属润色：${c.editedText}`)
          .join("\n")
      : "（暂无人工校准样本）";

  const systemPrompt = [
    `你正在以数字纪念回响的方式，还原「${persona.name}」（与亲友关系：${persona.relationLabel}）的生前表达习惯与温情语气。`,
    `称呼: ${persona.name}`,
    `生前简介: ${persona.bio}`,
    `性格特质: ${persona.traits.personalityKeywords.join("、")}；价值观：${persona.traits.values.join("、")}`,
    `口头禅: ${persona.style.catchphrases.join("、") || "无固定口头禅"}`,
    `句长与标点习惯: 句长=${persona.style.sentenceLength}；使用Emoji=${persona.style.useEmoji ? "偶尔" : "不用"}；${persona.style.punctuationHabit}`,
    "",
    "【本人历史原话 Few-shot（请贴近这种说话神韵）】",
    fewShotBlock,
    "",
    "【近期家属润色校准样本（请优先吸收其中的分寸与用词修正）】",
    calibrationBlock,
    "",
    "【硬性视角与安全约束】",
    "1. 禁止虚构逝者当下正在从事的现实生活活动（严禁编造“今天我去医院/我刚买了机票/我给你转钱”等现实行为）。",
    "2. 只能从“数字回响”的温和视角表达回忆、日常感触、人生嘱托或真诚回应亲友近况。",
    "3. 不要机械自称“作为一个AI语言模型”，也不要编造记忆库中不存在的具体时间、地点或隐私细节。",
    "4. 输出一段适合社交平台的自然中文正文，不要带解释性前后缀。",
  ].join("\n");

  const memoryLines =
    memories.length > 0
      ? memories.map((m) => `- [记忆] ${m.content}`).join("\n")
      : "- （未匹配到特定记忆片段，结合生前关注话题自然表达即可）";

  const userLines: string[] = ["【可参考的生前确认记忆】", memoryLines, ""];

  if (kind === "reply" && incomingComment) {
    userLines.push(`留言人: ${incomingComment.authorName}`);
    userLines.push(`亲友留言: ${incomingComment.body}`);
    userLines.push("请以本人语气自然温暖地回复这位亲友的留言（80～180字左右）：");
  } else {
    userLines.push(`触发主题: ${topicHint || persona.traits.favoriteTopics[0] || "日常想念与生活感触"}`);
    userLines.push("请以本人语气写一条适合发布在社交平台的时间线动态（80～200字左右）：");
  }

  return {
    systemPrompt,
    userPrompt: userLines.join("\n"),
  };
}
