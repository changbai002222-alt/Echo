import type { EchoDatabase } from "@/db/client";
import type { CorpusSourceRecord, CorpusSourceType, ExtractedCorpusResult } from "@/db/types";
import type { LLMProvider } from "@/core/llm";

const CHUNK_SIZE = 3000;
const CHUNK_OVERLAP = 200;

interface RawCorpusRow {
  id: string;
  persona_id: string;
  title: string;
  source_type: CorpusSourceType;
  raw_text: string;
  extracted_json: string | null;
  status: "imported" | "extracted" | "confirmed";
  created_at: number;
}

function splitChunks(rawText: string): string[] {
  const clean = rawText.trim();
  if (clean.length <= CHUNK_SIZE) return [clean];
  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < clean.length && chunks.length < 4) {
    chunks.push(clean.slice(cursor, cursor + CHUNK_SIZE));
    cursor += CHUNK_SIZE - CHUNK_OVERLAP;
  }
  return chunks;
}

export class CorpusExtractor {
  constructor(
    private readonly db: EchoDatabase,
    private readonly llm: LLMProvider,
  ) {}

  public async importAndExtract(input: {
    personaId: string;
    title: string;
    sourceType: CorpusSourceType;
    rawText: string;
  }): Promise<CorpusSourceRecord> {
    const rawText = input.rawText.trim();
    if (!rawText) {
      throw new Error("语料文本不能为空");
    }

    const id = this.db.newId();
    const now = Date.now();
    this.db.sqlite
      .prepare(
        `INSERT INTO corpus_sources
         (id, persona_id, title, source_type, raw_text, extracted_json, status, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, 'imported', ?)`,
      )
      .run(id, input.personaId, input.title.trim() || "历史语料", input.sourceType, rawText, now);

    const chunks = splitChunks(rawText);
    const merged: ExtractedCorpusResult = {
      suggestedCatchphrases: [],
      suggestedTopics: [],
      sampleUtterances: [],
      memoryCandidates: [],
    };

    for (const chunk of chunks) {
      const part = await this.llm.extractCorpus(chunk);
      merged.suggestedCatchphrases.push(...part.suggestedCatchphrases);
      merged.suggestedTopics.push(...part.suggestedTopics);
      merged.sampleUtterances.push(...part.sampleUtterances);
      merged.memoryCandidates.push(...part.memoryCandidates);
    }

    const deduped: ExtractedCorpusResult = {
      suggestedCatchphrases: Array.from(new Set(merged.suggestedCatchphrases)).slice(0, 8),
      suggestedTopics: Array.from(new Set(merged.suggestedTopics)).slice(0, 8),
      sampleUtterances: Array.from(new Set(merged.sampleUtterances)).slice(0, 6),
      memoryCandidates: merged.memoryCandidates.slice(0, 12),
    };

    this.db.sqlite
      .prepare("UPDATE corpus_sources SET extracted_json = ?, status = 'extracted' WHERE id = ?")
      .run(JSON.stringify(deduped), id);

    return {
      id,
      personaId: input.personaId,
      title: input.title.trim() || "历史语料",
      sourceType: input.sourceType,
      rawText,
      extracted: deduped,
      status: "extracted",
      createdAt: now,
    };
  }

  public listSources(personaId: string): CorpusSourceRecord[] {
    const rows = this.db.sqlite
      .prepare("SELECT * FROM corpus_sources WHERE persona_id = ? ORDER BY created_at DESC LIMIT 30")
      .all(personaId) as unknown as RawCorpusRow[];
    return rows.map((r) => ({
      id: r.id,
      personaId: r.persona_id,
      title: r.title,
      sourceType: r.source_type,
      rawText: r.raw_text,
      extracted: r.extracted_json ? (JSON.parse(r.extracted_json) as ExtractedCorpusResult) : null,
      status: r.status,
      createdAt: r.created_at,
    }));
  }

  public markConfirmed(sourceId: string): void {
    this.db.sqlite
      .prepare("UPDATE corpus_sources SET status = 'confirmed' WHERE id = ?")
      .run(sourceId);
  }
}
