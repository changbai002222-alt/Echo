import type { EchoDatabase } from "@/db/client";
import { buildFtsQuery, tokenizeForFts } from "@/db/fts";
import type { MemoryRecord } from "@/db/types";

interface RawMemoryRow {
  id: string;
  persona_id: string;
  source_id: string | null;
  content: string;
  tags_json: string;
  event_date: string | null;
  importance: number;
  is_confirmed: number;
  created_at: number;
}

function mapRow(row: RawMemoryRow): MemoryRecord {
  let tags: string[] = [];
  try {
    tags = JSON.parse(row.tags_json) as string[];
  } catch {
    tags = [];
  }
  return {
    id: row.id,
    personaId: row.persona_id,
    sourceId: row.source_id,
    content: row.content,
    tags,
    eventDate: row.event_date,
    importance: row.importance,
    isConfirmed: row.is_confirmed === 1,
    createdAt: row.created_at,
  };
}

export class MemoryService {
  constructor(private readonly db: EchoDatabase) {}

  public addMemories(
    personaId: string,
    items: Array<{
      content: string;
      tags?: string[];
      eventDate?: string | null;
      importance?: number;
      isConfirmed?: boolean;
      sourceId?: string | null;
    }>,
  ): MemoryRecord[] {
    const now = Date.now();
    const insertMem = this.db.sqlite.prepare(
      `INSERT INTO memories
       (id, persona_id, source_id, content, tags_json, event_date, importance, is_confirmed, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertFts = this.db.sqlite.prepare(
      `INSERT INTO memories_fts (memory_id, persona_id, content_tokens, tags_tokens)
       VALUES (?, ?, ?, ?)`,
    );

    const created: MemoryRecord[] = [];
    this.db.transaction(() => {
      for (const item of items) {
        const content = item.content.trim();
        if (!content) continue;
        const id = this.db.newId();
        const tags = Array.from(new Set((item.tags ?? []).map((t) => t.trim()).filter(Boolean)));
        const importance = Math.min(5, Math.max(1, Math.round(item.importance ?? 3)));
        const isConfirmed = item.isConfirmed !== false;
        const eventDate = item.eventDate?.trim() || null;

        insertMem.run(
          id,
          personaId,
          item.sourceId ?? null,
          content,
          JSON.stringify(tags),
          eventDate,
          importance,
          isConfirmed ? 1 : 0,
          now,
        );
        insertFts.run(
          id,
          personaId,
          tokenizeForFts(content),
          tokenizeForFts(tags.join(" ")),
        );
        created.push({
          id,
          personaId,
          sourceId: item.sourceId ?? null,
          content,
          tags,
          eventDate,
          importance,
          isConfirmed,
          createdAt: now,
        });
      }
    });
    return created;
  }

  public listMemories(personaId: string, opts?: { query?: string; includeUnconfirmed?: boolean }): MemoryRecord[] {
    const q = opts?.query?.trim() ?? "";
    const includeUnconfirmed = opts?.includeUnconfirmed ?? false;

    if (q) {
      const ftsExpr = buildFtsQuery(q);
      if (ftsExpr) {
        const sql = includeUnconfirmed
          ? `SELECT m.* FROM memories m
             JOIN memories_fts f ON f.memory_id = m.id
             WHERE m.persona_id = ? AND memories_fts MATCH ?
             ORDER BY bm25(memories_fts), m.importance DESC, m.created_at DESC
             LIMIT 50`
          : `SELECT m.* FROM memories m
             JOIN memories_fts f ON f.memory_id = m.id
             WHERE m.persona_id = ? AND m.is_confirmed = 1 AND memories_fts MATCH ?
             ORDER BY bm25(memories_fts), m.importance DESC, m.created_at DESC
             LIMIT 50`;
        const rows = this.db.sqlite.prepare(sql).all(personaId, ftsExpr) as unknown as RawMemoryRow[];
        if (rows.length > 0) return rows.map(mapRow);
      }
      const like = `%${q}%`;
      const sql = includeUnconfirmed
        ? `SELECT * FROM memories WHERE persona_id = ? AND (content LIKE ? OR tags_json LIKE ?) ORDER BY importance DESC, created_at DESC LIMIT 50`
        : `SELECT * FROM memories WHERE persona_id = ? AND is_confirmed = 1 AND (content LIKE ? OR tags_json LIKE ?) ORDER BY importance DESC, created_at DESC LIMIT 50`;
      const rows = this.db.sqlite.prepare(sql).all(personaId, like, like) as unknown as RawMemoryRow[];
      return rows.map(mapRow);
    }

    const sql = includeUnconfirmed
      ? `SELECT * FROM memories WHERE persona_id = ? ORDER BY importance DESC, created_at DESC LIMIT 100`
      : `SELECT * FROM memories WHERE persona_id = ? AND is_confirmed = 1 ORDER BY importance DESC, created_at DESC LIMIT 100`;
    const rows = this.db.sqlite.prepare(sql).all(personaId) as unknown as RawMemoryRow[];
    return rows.map(mapRow);
  }

  public deleteMemory(personaId: string, memoryId: string): boolean {
    let changes = 0;
    this.db.transaction(() => {
      const res = this.db.sqlite
        .prepare("DELETE FROM memories WHERE id = ? AND persona_id = ?")
        .run(memoryId, personaId);
      changes = Number(res.changes ?? 0);
      if (changes > 0) {
        this.db.sqlite.prepare("DELETE FROM memories_fts WHERE memory_id = ?").run(memoryId);
      }
    });
    return changes > 0;
  }

  /**
   * Recall up to `limit` confirmed memories ranked by FTS5 relevance,
   * anniversary date proximity (MM-DD match), and importance score.
   */
  public recallMemories(
    personaId: string,
    queryText: string,
    todayMmDd: string,
    limit = 5,
  ): MemoryRecord[] {
    const allConfirmed = this.listMemories(personaId, { includeUnconfirmed: false });
    if (allConfirmed.length === 0) return [];

    const ftsScores = new Map<string, number>();
    const ftsExpr = buildFtsQuery(queryText);
    if (ftsExpr) {
      const matched = this.db.sqlite
        .prepare(
          `SELECT memory_id, bm25(memories_fts) AS rank
           FROM memories_fts
           WHERE persona_id = ? AND memories_fts MATCH ?
           ORDER BY rank LIMIT 30`,
        )
        .all(personaId, ftsExpr) as Array<{ memory_id: string; rank: number }>;

      matched.forEach((row, index) => {
        ftsScores.set(row.memory_id, Math.max(1, 10 - index));
      });
    }

    const scored = allConfirmed.map((mem) => {
      let score = mem.importance * 2;
      score += ftsScores.get(mem.id) ?? 0;
      if (mem.eventDate && mem.eventDate.endsWith(todayMmDd)) {
        score += 15;
      }
      return { mem, score };
    });

    scored.sort((a, b) => b.score - a.score || b.mem.createdAt - a.mem.createdAt);
    return scored.slice(0, limit).map((s) => s.mem);
  }
}
