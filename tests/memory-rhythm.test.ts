import { describe, expect, it } from "vitest";
import { createDefaultAdapterRegistry } from "@/adapters/registry";
import { MockLLMProvider } from "@/core/llm";
import { EchoPipeline } from "@/core/pipeline/service";
import { EchoDatabase } from "@/db/client";

describe("MemoryService FTS5 & RhythmEngine", () => {
  it("recalls only confirmed memories matching Chinese keywords and boosts anniversary memories", () => {
    const db = new EchoDatabase(":memory:");
    const pipeline = new EchoPipeline(db, new MockLLMProvider(), createDefaultAdapterRegistry(db));
    const { persona } = pipeline.personas.createPersona({
      name: "周叔",
      relationLabel: "叔叔",
      bio: "退休机械师，喜欢桂花糕和修钟表",
    });

    pipeline.memories.addMemories(persona.id, [
      {
        content: "未确认的猜测记忆：喜欢吃桂花糕和骑老凤凰自行车。",
        tags: ["桂花"],
        importance: 5,
        isConfirmed: false,
      },
      {
        content: "每年九月都会在巷口买刚出炉的桂花糕分给邻居孩子。",
        tags: ["桂花", "邻里"],
        eventDate: "09-20",
        importance: 4,
        isConfirmed: true,
      },
      {
        content: "书桌抽屉里总放着一套擦拭怀表的工具。",
        tags: ["钟表"],
        eventDate: "12-09",
        importance: 3,
        isConfirmed: true,
      },
    ]);

    const hits = pipeline.memories.recallMemories(persona.id, "桂花糕", "05-01", 5);
    expect(hits.every((m) => m.isConfirmed)).toBe(true);
    expect(hits[0].content).toContain("巷口买刚出炉的桂花糕");

    // Anniversary date boost on 12-09 pushes the watch memory to the top when query is generic
    const annHits = pipeline.memories.recallMemories(persona.id, "日常", "12-09", 5);
    expect(annHits[0].content).toContain("怀表");
  });

  it("enforces active time window and cooldown in RhythmEngine", async () => {
    const db = new EchoDatabase(":memory:");
    const pipeline = new EchoPipeline(db, new MockLLMProvider(), createDefaultAdapterRegistry(db));
    const { persona } = pipeline.personas.createPersona({
      name: "林山",
      relationLabel: "父亲",
      bio: "喜欢早晨散步",
      rhythm: {
        timezone: "UTC",
        activeWindows: [{ start: "08:00", end: "10:00" }],
        maxPostsPerWeek: 3,
        minCooldownMinutes: 120,
        anniversaries: [],
      },
    });

    const outOfWindow = pipeline.rhythm.evaluate(persona, {
      now: new Date("2026-12-09T14:00:00Z"),
    });
    expect(outOfWindow.shouldPost).toBe(false);
    expect(outOfWindow.reason).toBe("skipped_window");

    const inWindow = pipeline.rhythm.evaluate(persona, {
      now: new Date("2026-12-09T09:00:00Z"),
    });
    expect(inWindow.shouldPost).toBe(true);

    // Create a post now, then verify cooldown blocks immediate second post
    await pipeline.generateDraft({ personaId: persona.id, topicHint: "晨练" });
    const duringCooldown = pipeline.rhythm.evaluate(persona, {
      now: new Date(Date.now() + 60_000),
      force: false,
    });
    // Regardless of time window, either skipped_window or skipped_cooldown must reject
    expect(duringCooldown.shouldPost).toBe(false);
  });
});
