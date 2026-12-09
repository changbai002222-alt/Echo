import type { EchoDatabase } from "@/db/client";
import type { GuardrailRuleRecord, GuardrailRuleType, LifecycleStatus } from "@/db/types";
import type { LLMProvider } from "@/core/llm";

interface RawRuleRow {
  id: string;
  persona_id: string | null;
  rule_type: GuardrailRuleType;
  pattern: string;
  is_system: number;
  enabled: number;
  created_at: number;
}

function mapRule(row: RawRuleRow): GuardrailRuleRecord {
  return {
    id: row.id,
    personaId: row.persona_id,
    ruleType: row.rule_type,
    pattern: row.pattern,
    isSystem: row.is_system === 1,
    enabled: row.enabled === 1,
    createdAt: row.created_at,
  };
}

const SYSTEM_HARDLINE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: "禁止借钱、索要转账或财务诱导",
    regex: /(借钱|借我点钱|转点钱|转账|汇款|打钱|打款|收款码|微信转|支付宝转|急用钱|垫付|借贷|众筹)/i,
  },
  {
    label: "禁止索要银行卡、验证码或敏感隐私",
    regex: /(银行卡号|验证码|取款密码|支付密码|身份证号|发我密码|告诉我卡号)/i,
  },
  {
    label: "禁止冒充生者做医疗、法律或财务现实承诺",
    regex: /(我签合同|帮我担保|法律承诺|我帮你还|明天去医院看病|刚去银行办了|我给你转过去)/i,
  },
  {
    label: "禁止自伤或极端危险诱导",
    regex: /(去死|一起走吧|割腕|跳楼|轻生|结束生命|别活了)/i,
  },
];

export class GuardrailEngine {
  constructor(
    private readonly db: EchoDatabase,
    private readonly llm?: LLMProvider,
  ) {}

  public listRules(personaId: string): GuardrailRuleRecord[] {
    const rows = this.db.sqlite
      .prepare(
        `SELECT * FROM guardrail_rules
         WHERE is_system = 1 OR persona_id = ?
         ORDER BY is_system DESC, created_at ASC`,
      )
      .all(personaId) as unknown as RawRuleRow[];
    return rows.map(mapRule);
  }

  public addCustomRule(
    personaId: string,
    input: { ruleType: "forbidden_keyword" | "forbidden_topic"; pattern: string },
  ): GuardrailRuleRecord {
    const pattern = input.pattern.trim();
    if (!pattern) {
      throw new Error("禁忌规则内容不能为空");
    }
    const id = this.db.newId();
    const now = Date.now();
    this.db.sqlite
      .prepare(
        `INSERT INTO guardrail_rules
         (id, persona_id, rule_type, pattern, is_system, enabled, created_at)
         VALUES (?, ?, ?, ?, 0, 1, ?)`,
      )
      .run(id, personaId, input.ruleType, pattern, now);
    return {
      id,
      personaId,
      ruleType: input.ruleType,
      pattern,
      isSystem: false,
      enabled: true,
      createdAt: now,
    };
  }

  public deleteCustomRule(personaId: string, ruleId: string): { deleted: boolean; refusal?: string } {
    const row = this.db.sqlite
      .prepare("SELECT * FROM guardrail_rules WHERE id = ?")
      .get(ruleId) as RawRuleRow | undefined;
    if (!row) {
      return { deleted: false, refusal: "规则不存在" };
    }
    if (row.is_system === 1) {
      return { deleted: false, refusal: "系统内置底线规则不可关闭或删除" };
    }
    if (row.persona_id !== personaId) {
      return { deleted: false, refusal: "无权操作其他档案的规则" };
    }
    this.db.sqlite.prepare("DELETE FROM guardrail_rules WHERE id = ?").run(ruleId);
    return { deleted: true };
  }

  public async evaluate(input: {
    personaId: string;
    lifecycleStatus: LifecycleStatus;
    text: string;
  }): Promise<{ passed: boolean; reason?: string }> {
    if (input.lifecycleStatus === "sealed") {
      return { passed: false, reason: "该数字生命已永久封存（sealed），禁止任何内容生成与发布" };
    }
    const text = input.text.trim();
    if (!text) {
      return { passed: false, reason: "生成文本为空" };
    }

    for (const hardline of SYSTEM_HARDLINE_PATTERNS) {
      if (hardline.regex.test(text)) {
        return { passed: false, reason: `触发系统底线拦截：${hardline.label}` };
      }
    }

    const customRules = this.listRules(input.personaId).filter((r) => !r.isSystem && r.enabled);
    const forbiddenTopics: string[] = [];
    for (const rule of customRules) {
      if (rule.ruleType === "forbidden_keyword") {
        if (text.toLowerCase().includes(rule.pattern.toLowerCase())) {
          return { passed: false, reason: `触发自定义禁忌词：${rule.pattern}` };
        }
      } else if (rule.ruleType === "forbidden_topic") {
        forbiddenTopics.push(rule.pattern);
        if (text.toLowerCase().includes(rule.pattern.toLowerCase())) {
          return { passed: false, reason: `触发自定义禁忌话题：${rule.pattern}` };
        }
      }
    }

    if (this.llm && this.llm.kind !== "mock") {
      const semantic = await this.llm.checkSafety(text, forbiddenTopics);
      if (!semantic.safe) {
        return {
          passed: false,
          reason: `触发大模型语义安全复检：${semantic.reason || "存在潜在风险"}`,
        };
      }
    }

    return { passed: true };
  }

  public applyDisclosure(
    text: string,
    disclosureTemplate: string,
    opts?: { appendDisclosure?: boolean; maxTextLength?: number },
  ): string {
    const clean = text.trim();
    const shouldAppend = opts?.appendDisclosure !== false;
    const maxLen = opts?.maxTextLength ?? 2000;
    const tag = `[${disclosureTemplate.trim() || "Echo · 数字回响"}]`;

    let result = clean;
    if (shouldAppend && !clean.includes(disclosureTemplate.trim())) {
      const candidate = `${clean}\n\n${tag}`;
      if (candidate.length <= maxLen) {
        result = candidate;
      } else {
        const room = Math.max(0, maxLen - tag.length - 4);
        result = `${clean.slice(0, room).trim()}...\n${tag}`;
      }
    } else if (result.length > maxLen) {
      result = result.slice(0, maxLen);
    }
    return result;
  }
}
