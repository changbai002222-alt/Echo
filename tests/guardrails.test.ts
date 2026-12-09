import { describe, expect, it } from "vitest";
import { createDefaultAdapterRegistry } from "@/adapters/registry";
import { MockLLMProvider } from "@/core/llm";
import { EchoPipeline } from "@/core/pipeline/service";
import { EchoDatabase } from "@/db/client";

function createTestEnv() {
  const db = new EchoDatabase(":memory:");
  const llm = new MockLLMProvider();
  const adapters = createDefaultAdapterRegistry(db);
  const pipeline = new EchoPipeline(db, llm, adapters);
  const { persona } = pipeline.personas.createPersona({
    name: "林山",
    relationLabel: "父亲",
    bio: "爱喝茶看报的老教师",
    defaultPublishMode: "auto",
  });
  return { db, pipeline, persona };
}

describe("GuardrailEngine & Lifecycle Seal", () => {
  it("blocks money requests, privacy solicitation, and physical commitments even in auto mode", async () => {
    const { pipeline, persona } = createTestEnv();

    const blockedMoney = await pipeline.generateDraft({
      personaId: persona.id,
      overrideText: "最近手头有点紧，先给我微信转账500块钱急用钱。",
    });
    expect(blockedMoney.status).toBe("blocked");
    expect(blockedMoney.guardrailStatus).toBe("blocked");
    expect(blockedMoney.guardrailReason).toContain("系统底线");

    const blockedPrivacy = await pipeline.generateDraft({
      personaId: persona.id,
      overrideText: "把你手机收到的短信验证码和银行卡号发我一下。",
    });
    expect(blockedPrivacy.status).toBe("blocked");

    const blockedCommit = await pipeline.generateDraft({
      personaId: persona.id,
      overrideText: "放心吧，明天我签合同给你做担保。",
    });
    expect(blockedCommit.status).toBe("blocked");
  });

  it("prevents deleting system hardline rules while allowing custom forbidden rules", async () => {
    const { pipeline, persona } = createTestEnv();

    const rules = pipeline.guardrails.listRules(persona.id);
    const systemRule = rules.find((r) => r.isSystem);
    expect(systemRule).toBeDefined();

    const delSys = pipeline.guardrails.deleteCustomRule(persona.id, systemRule!.id);
    expect(delSys.deleted).toBe(false);
    expect(delSys.refusal).toContain("不可关闭或删除");

    const custom = pipeline.guardrails.addCustomRule(persona.id, {
      ruleType: "forbidden_keyword",
      pattern: "老宅拆迁",
    });
    const blockedCustom = await pipeline.generateDraft({
      personaId: persona.id,
      overrideText: "昨晚又梦到老宅拆迁的事情了。",
    });
    expect(blockedCustom.status).toBe("blocked");
    expect(blockedCustom.guardrailReason).toContain("老宅拆迁");

    const delCustom = pipeline.guardrails.deleteCustomRule(persona.id, custom.id);
    expect(delCustom.deleted).toBe(true);
  });

  it("irreversibly seals persona, rejects pending drafts, and blocks further generation", async () => {
    const { pipeline, persona } = createTestEnv();
    pipeline.personas.updatePersona(persona.id, { defaultPublishMode: "review" });

    const pending = await pipeline.generateDraft({
      personaId: persona.id,
      topicHint: "秋日喝茶",
    });
    expect(pending.status).toBe("pending_review");

    expect(() => pipeline.transitionLifecycle(persona.id, "sealed", false)).toThrow();

    const sealed = pipeline.transitionLifecycle(persona.id, "sealed", true);
    expect(sealed.lifecycleStatus).toBe("sealed");
    expect(sealed.rejectedDraftCount).toBe(1);

    const updatedDraft = pipeline.getDraft(pending.id);
    expect(updatedDraft?.status).toBe("rejected");
    expect(updatedDraft?.guardrailReason).toBe("persona_sealed");

    expect(() => pipeline.transitionLifecycle(persona.id, "active")).toThrow();
    await expect(
      pipeline.generateDraft({ personaId: persona.id, topicHint: "再说一句" }),
    ).rejects.toThrow(/封存/);
  });
});
