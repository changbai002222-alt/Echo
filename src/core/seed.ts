import type { SandboxAdapter } from "@/adapters/sandbox";
import type { EchoRuntime } from "./context";

export async function ensureDemoPersonaSeed(runtime: EchoRuntime): Promise<{
  seeded: boolean;
  personaId: string;
}> {
  const existing = runtime.pipeline.personas.listPersonas();
  if (existing.length > 0) {
    return { seeded: false, personaId: existing[0].id };
  }

  const { persona, defaultAccount } = runtime.pipeline.personas.createPersona({
    name: "林山",
    relationLabel: "父亲",
    bio: "生前在江南小城做中学语文老师，爱泡正山小种、侍弄阳台的月季与铜钱草，习惯在清晨散步后记几句碎碎念。",
    traits: {
      personalityKeywords: ["温厚", "细心", "念旧", "爱说家常"],
      warmthLevel: "warm",
      talkativeness: "balanced",
      values: ["好好吃饭比什么都强", "待人宽厚", "惜物守时"],
      favoriteTopics: ["阳台花草", "老茶与天气", "旧日读书事", "叮嘱家人天凉加衣"],
    },
    style: {
      catchphrases: ["慢慢来，别着急", "记得先喝口热茶"],
      sentenceLength: "medium",
      useEmoji: false,
      punctuationHabit: "偏好全角逗号与句号，语句平实温和",
      sampleUtterances: [
        "早上起雾了，阳台的月季刚冒两个花苞，先喝口热茶再出门。",
        "工作再忙也别拿冷饭将就，慢慢来，别着急。",
        "翻到以前抄的那页诗，字虽然淡了，读起来还是舒坦。",
      ],
    },
    rhythm: {
      timezone: "Asia/Shanghai",
      activeWindows: [
        { start: "07:00", end: "10:00" },
        { start: "19:30", end: "22:30" },
      ],
      maxPostsPerWeek: 3,
      minCooldownMinutes: 360,
      anniversaries: [{ date: "10-15", label: "生日纪念" }],
    },
    defaultPublishMode: "review",
    disclosureTemplate: "Echo · 数字回响",
  });

  runtime.pipeline.memories.addMemories(persona.id, [
    {
      content: "每年秋天第一场桂花开时，都会摘一小枝晒干收在铁茶叶罐里，说泡茶香。",
      tags: ["老茶与天气", "秋日", "习惯"],
      eventDate: "09-20",
      importance: 5,
      isConfirmed: true,
    },
    {
      content: "总叮嘱女儿加班晚归时在楼下买碗热汤面，不要空着肚子睡觉。",
      tags: ["亲友羁绊", "饮食日常", "叮嘱"],
      importance: 5,
      isConfirmed: true,
    },
    {
      content: "阳台上那盆养了七年的铜钱草，最怕正午暴晒，每天傍晚浇半勺水。",
      tags: ["阳台花草", "生活偏好"],
      importance: 4,
      isConfirmed: true,
    },
  ]);

  runtime.pipeline.guardrails.addCustomRule(persona.id, {
    ruleType: "forbidden_topic",
    pattern: "旧宅拆迁纠纷",
  });

  const sandbox = runtime.adapters.get("sandbox") as SandboxAdapter;
  const accountCfg = {
    id: defaultAccount.id,
    personaId: persona.id,
    adapterId: defaultAccount.adapterId,
    accountLabel: defaultAccount.accountLabel,
    config: defaultAccount.config,
    credentialsRef: null,
    lastCursor: defaultAccount.lastCursor,
  };

  const post = await sandbox.publishPost({
    account: accountCfg,
    text: "今早的风带了点桂花凉意，阳台那盆铜钱草又抽了几片新叶。记得先喝口热茶，出门别忘了添件外衣。\n\n[Echo · 数字回响]",
  });

  sandbox.addVisitorComment({
    platformAccountId: defaultAccount.id,
    parentId: post.externalId,
    authorName: "女儿 · 小安",
    body: "爸，今天公司加班刚吃完热汤面，看你写的又想起你以前泡的桂花茶了。",
  });

  // Trigger a pending review reply draft so the review queue immediately shows a real item
  await runtime.pipeline.runTick({ personaId: persona.id });

  return { seeded: true, personaId: persona.id };
}
