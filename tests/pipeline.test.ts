import { describe, expect, it } from "vitest";
import { createDefaultAdapterRegistry } from "@/adapters/registry";
import type { PlatformAdapter } from "@/adapters/types";
import { MockLLMProvider } from "@/core/llm";
import { EchoPipeline } from "@/core/pipeline/service";
import { EchoDatabase } from "@/db/client";

describe("EchoPipeline state machine & calibrations", () => {
  it("routes review mode to pending_review, records calibration on edit_approve, and publishes", async () => {
    const db = new EchoDatabase(":memory:");
    const pipeline = new EchoPipeline(db, new MockLLMProvider(), createDefaultAdapterRegistry(db));

    const { persona } = pipeline.personas.createPersona({
      name: "陈姨",
      relationLabel: "外婆",
      bio: "喜欢在午后晒太阳织毛衣",
      defaultPublishMode: "review",
    });

    const draft = await pipeline.generateDraft({
      personaId: persona.id,
      topicHint: "午后晒太阳",
    });
    expect(draft.status).toBe("pending_review");
    expect(draft.finalText).toContain("Echo · 数字回响");

    const edited = await pipeline.decideDraft({
      draftId: draft.id,
      action: "edit_approve",
      editedText: "今天太阳真暖和，阳台的被子晒得香香的，你们回家记得早点休息。",
    });
    expect(edited.status).toBe("published");
    expect(edited.externalPostId).toBeTruthy();

    const calibrations = pipeline.listCalibrations(persona.id);
    expect(calibrations).toHaveLength(1);
    expect(calibrations[0].originalText).toBe(draft.generatedText);
    expect(calibrations[0].editedText).toContain("太阳真暖和");
  });

  it("publishes immediately in auto mode and supports retry after publish_failed", async () => {
    const db = new EchoDatabase(":memory:");
    const registry = createDefaultAdapterRegistry(db);

    let shouldFail = true;
    const flakyAdapter: PlatformAdapter = {
      id: "flaky",
      displayName: "测试波动平台",
      capabilities: {
        canPost: true,
        canReply: false,
        canPollComments: false,
        maxTextLength: 500,
      },
      async healthCheck() {
        return { ok: !shouldFail };
      },
      async publishPost() {
        if (shouldFail) throw new Error("network timeout");
        return { externalId: "ext-ok-1" };
      },
      async fetchIncomingEvents() {
        return { events: [] };
      },
      async replyToEvent() {
        return { externalId: "rep-1" };
      },
    };
    registry.register(flakyAdapter);

    const pipeline = new EchoPipeline(db, new MockLLMProvider(), registry);
    const { persona } = pipeline.personas.createPersona({
      name: "阿哲",
      relationLabel: "好友",
      bio: "热爱摄影与徒步",
      defaultPublishMode: "auto",
    });

    const accId = db.newId();
    db.sqlite
      .prepare(
        `INSERT INTO platform_accounts
         (id, persona_id, adapter_id, account_label, publish_mode_override, config_json, credentials_ref, last_cursor, enabled, created_at)
         VALUES (?, ?, 'flaky', '波动通道', 'inherit', '{"appendDisclosure":true}', NULL, NULL, 1, ?)`,
      )
      .run(accId, persona.id, Date.now());

    const failed = await pipeline.generateDraft({
      personaId: persona.id,
      platformAccountId: accId,
      topicHint: "山顶日出",
    });
    expect(failed.status).toBe("publish_failed");
    expect(failed.errorMessage).toContain("network timeout");

    shouldFail = false;
    const retried = await pipeline.decideDraft({
      draftId: failed.id,
      action: "retry",
    });
    expect(retried.status).toBe("published");
    expect(retried.externalPostId).toBe("ext-ok-1");
  });
});
