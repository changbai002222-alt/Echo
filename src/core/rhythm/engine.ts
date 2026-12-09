import type { EchoDatabase } from "@/db/client";
import type { PersonaRecord } from "@/db/types";

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((v) => Number(v));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function getLocalClock(now: Date, timeZone: string): { hhmm: string; mmdd: string; slotKey: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = map.get("year") ?? "2026";
  const month = map.get("month") ?? "01";
  const day = map.get("day") ?? "01";
  const hour = map.get("hour") === "24" ? "00" : (map.get("hour") ?? "00");
  const minuteNum = Number(map.get("minute") ?? "0");
  const minute = String(minuteNum).padStart(2, "0");
  const slotHalf = minuteNum < 30 ? "00" : "30";

  return {
    hhmm: `${hour}:${minute}`,
    mmdd: `${month}-${day}`,
    slotKey: `${year}-${month}-${day}T${hour}:${slotHalf}`,
  };
}

export interface RhythmDecision {
  shouldPost: boolean;
  reason: string;
  triggerType: "rhythm_daily" | "anniversary";
  topicHint?: string;
  slotKey: string;
  todayMmDd: string;
}

export class RhythmEngine {
  constructor(private readonly db: EchoDatabase) {}

  public evaluate(
    persona: PersonaRecord,
    opts?: { now?: Date; force?: boolean },
  ): RhythmDecision {
    const now = opts?.now ?? new Date();
    const clock = getLocalClock(now, persona.rhythm.timezone || "Asia/Shanghai");

    if (persona.lifecycleStatus !== "active") {
      return {
        shouldPost: false,
        reason: persona.lifecycleStatus === "sealed" ? "skipped_sealed" : "skipped_paused",
        triggerType: "rhythm_daily",
        slotKey: clock.slotKey,
        todayMmDd: clock.mmdd,
      };
    }

    const anniversary = persona.rhythm.anniversaries.find((a) => a.date === clock.mmdd);

    if (!opts?.force) {
      // 1. Check active time windows
      const curMin = parseMinutes(clock.hhmm);
      const inWindow =
        persona.rhythm.activeWindows.length === 0 ||
        persona.rhythm.activeWindows.some((w) => {
          const s = parseMinutes(w.start);
          const e = parseMinutes(w.end);
          return s <= e ? curMin >= s && curMin <= e : curMin >= s || curMin <= e;
        });

      if (!inWindow && !anniversary) {
        return {
          shouldPost: false,
          reason: "skipped_window",
          triggerType: "rhythm_daily",
          slotKey: clock.slotKey,
          todayMmDd: clock.mmdd,
        };
      }

      // 2. Check weekly cap and cooldown
      const weekAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
      const weeklyRow = this.db.sqlite
        .prepare(
          `SELECT COUNT(*) AS cnt, MAX(created_at) AS last_at
           FROM content_drafts
           WHERE persona_id = ? AND kind = 'post' AND status != 'rejected' AND status != 'blocked' AND created_at >= ?`,
        )
        .get(persona.id, weekAgo) as { cnt: number; last_at: number | null };

      if ((weeklyRow.cnt ?? 0) >= persona.rhythm.maxPostsPerWeek) {
        return {
          shouldPost: false,
          reason: "skipped_weekly_cap",
          triggerType: anniversary ? "anniversary" : "rhythm_daily",
          slotKey: clock.slotKey,
          todayMmDd: clock.mmdd,
        };
      }

      const minCooldownMs = persona.rhythm.minCooldownMinutes * 60 * 1000;
      if (weeklyRow.last_at && now.getTime() - weeklyRow.last_at < minCooldownMs) {
        return {
          shouldPost: false,
          reason: "skipped_cooldown",
          triggerType: anniversary ? "anniversary" : "rhythm_daily",
          slotKey: clock.slotKey,
          todayMmDd: clock.mmdd,
        };
      }
    }

    const topics = persona.traits.favoriteTopics;
    const topicHint = anniversary
      ? `纪念日：${anniversary.label}`
      : topics.length > 0
        ? topics[Math.floor(now.getMinutes() % topics.length)]
        : "生活随想";

    return {
      shouldPost: true,
      reason: anniversary ? "anniversary_trigger" : "rhythm_window_ready",
      triggerType: anniversary ? "anniversary" : "rhythm_daily",
      topicHint,
      slotKey: clock.slotKey,
      todayMmDd: clock.mmdd,
    };
  }
}
