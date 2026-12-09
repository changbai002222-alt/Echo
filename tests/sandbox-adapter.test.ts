import { describe, expect, it } from "vitest";
import { createDefaultAdapterRegistry } from "@/adapters/registry";
import type { SandboxAdapter } from "@/adapters/sandbox";
import { MockLLMProvider } from "@/core/llm";
import { EchoPipeline } from "@/core/pipeline/service";
import { EchoDatabase } from "@/db/client";

describe("SandboxAdapter contract & reply loop", () => {
  it("publishes posts, polls visitor comments via cursor, and replies in auto mode", async () => {
    const db = new EchoDatabase(":memory:");
    const registry = createDefaultAdapterRegistry(db);
    const pipeline = new EchoPipeline(db, new MockLLMProvider(), registry);

    const { persona, defaultAccount } = pipeline.personas.createPersona({
      name: "林山",
      relationLabel: "父亲",
      bio: "温和爱茶的老教师",
      defaultPublishMode: "auto",
    });

    const draft = await pipeline.generateDraft({
      personaId: persona.id,
      topicHint: "秋日泡茶",
    });
    expect(draft.status).toBe("published");
    expect(draft.externalPostId).toBeTruthy();

    const sandbox = registry.get("sandbox") as SandboxAdapter;
    const comment = sandbox.addVisitorComment({
      platformAccountId: defaultAccount.id,
      parentId: draft.externalPostId!,
      authorName: "女儿小安",
      body: "爸，今晚风有点大，喝了你说的那款热茶好暖和。",
    });
    expect(comment.authorRole).toBe("visitor");

    const tick = await pipeline.runTick({ personaId: persona.id });
    expect(tick.repliesCreated).toBe(1);

    // Second tick with updated cursor should not duplicate the reply
    const tickAgain = await pipeline.runTick({ personaId: persona.id });
    expect(tickAgain.repliesCreated).toBe(0);

    const timeline = sandbox.listTimeline(defaultAccount.id);
    expect(timeline.filter((i) => i.parentId === null)).toHaveLength(1);
    expect(timeline.filter((i) => i.parentId === draft.externalPostId && i.authorRole === "echo")).toHaveLength(1);
  });
});
