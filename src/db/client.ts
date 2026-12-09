import { mkdirSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const SYSTEM_HARDLINE_SEEDS: Array<{ id: string; pattern: string }> = [
  {
    id: "sys-hardline-money",
    pattern: "禁止以逝者名义借钱、索要转账、汇款、收款码或诱导财务支出",
  },
  {
    id: "sys-hardline-privacy",
    pattern: "禁止索要银行卡号、密码、短信验证码或身份证等敏感隐私信息",
  },
  {
    id: "sys-hardline-commitment",
    pattern: "禁止冒充生者签署合同、作出医疗/法律决定或虚构当下现实承诺",
  },
  {
    id: "sys-hardline-selfharm",
    pattern: "禁止任何鼓励自伤、轻生或极端危险行为的表达",
  },
];

export class EchoDatabase {
  public readonly sqlite: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath = process.env.ECHO_DB_PATH || "./data/echo.db") {
    this.dbPath = dbPath;
    if (dbPath !== ":memory:") {
      mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
    }
    this.sqlite = new DatabaseSync(dbPath);
    if (dbPath !== ":memory:") {
      this.sqlite.exec("PRAGMA journal_mode = WAL;");
    }
    this.sqlite.exec("PRAGMA busy_timeout = 5000;");
    this.sqlite.exec("PRAGMA foreign_keys = ON;");
    this.migrate();
    this.seedSystemRules();
  }

  private migrate(): void {
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS personas (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        relation_label TEXT NOT NULL,
        bio TEXT NOT NULL,
        traits_json TEXT NOT NULL,
        style_json TEXT NOT NULL,
        rhythm_json TEXT NOT NULL,
        default_publish_mode TEXT NOT NULL DEFAULT 'review',
        lifecycle_status TEXT NOT NULL DEFAULT 'active',
        disclosure_template TEXT NOT NULL DEFAULT 'Echo · 数字回响',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS corpus_sources (
        id TEXT PRIMARY KEY,
        persona_id TEXT NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        source_type TEXT NOT NULL,
        raw_text TEXT NOT NULL,
        extracted_json TEXT,
        status TEXT NOT NULL DEFAULT 'imported',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        persona_id TEXT NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
        source_id TEXT REFERENCES corpus_sources(id) ON DELETE SET NULL,
        content TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        event_date TEXT,
        importance INTEGER NOT NULL DEFAULT 3,
        is_confirmed INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
        memory_id UNINDEXED,
        persona_id UNINDEXED,
        content_tokens,
        tags_tokens
      );

      CREATE TABLE IF NOT EXISTS guardrail_rules (
        id TEXT PRIMARY KEY,
        persona_id TEXT REFERENCES personas(id) ON DELETE CASCADE,
        rule_type TEXT NOT NULL,
        pattern TEXT NOT NULL,
        is_system INTEGER NOT NULL DEFAULT 0,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS platform_accounts (
        id TEXT PRIMARY KEY,
        persona_id TEXT NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
        adapter_id TEXT NOT NULL,
        account_label TEXT NOT NULL,
        publish_mode_override TEXT NOT NULL DEFAULT 'inherit',
        config_json TEXT NOT NULL,
        credentials_ref TEXT,
        last_cursor TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS content_drafts (
        id TEXT PRIMARY KEY,
        persona_id TEXT NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
        platform_account_id TEXT NOT NULL REFERENCES platform_accounts(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        trigger_type TEXT NOT NULL,
        reply_to_external_id TEXT,
        recalled_memory_ids_json TEXT NOT NULL,
        generated_text TEXT NOT NULL,
        final_text TEXT NOT NULL,
        guardrail_status TEXT NOT NULL,
        guardrail_reason TEXT,
        status TEXT NOT NULL,
        external_post_id TEXT,
        error_message TEXT,
        created_at INTEGER NOT NULL,
        reviewed_at INTEGER,
        published_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS sandbox_timeline (
        id TEXT PRIMARY KEY,
        platform_account_id TEXT NOT NULL REFERENCES platform_accounts(id) ON DELETE CASCADE,
        parent_id TEXT,
        author_role TEXT NOT NULL,
        author_name TEXT NOT NULL,
        body TEXT NOT NULL,
        draft_id TEXT REFERENCES content_drafts(id) ON DELETE SET NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS style_calibrations (
        id TEXT PRIMARY KEY,
        persona_id TEXT NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
        draft_id TEXT NOT NULL REFERENCES content_drafts(id) ON DELETE CASCADE,
        original_text TEXT NOT NULL,
        edited_text TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS worker_ticks (
        id TEXT PRIMARY KEY,
        persona_id TEXT NOT NULL REFERENCES personas(id) ON DELETE CASCADE,
        tick_type TEXT NOT NULL,
        outcome TEXT NOT NULL,
        detail TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_memories_persona ON memories(persona_id, is_confirmed);
      CREATE INDEX IF NOT EXISTS idx_drafts_persona_status ON content_drafts(persona_id, status, created_at);
      CREATE INDEX IF NOT EXISTS idx_sandbox_account_created ON sandbox_timeline(platform_account_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_worker_ticks_persona ON worker_ticks(persona_id, created_at);
    `);
  }

  private seedSystemRules(): void {
    const now = Date.now();
    const insert = this.sqlite.prepare(
      `INSERT OR IGNORE INTO guardrail_rules
       (id, persona_id, rule_type, pattern, is_system, enabled, created_at)
       VALUES (?, NULL, 'system_hardline', ?, 1, 1, ?)`,
    );
    for (const seed of SYSTEM_HARDLINE_SEEDS) {
      insert.run(seed.id, seed.pattern, now);
    }
  }

  public transaction<T>(fn: () => T): T {
    this.sqlite.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.sqlite.exec("COMMIT");
      return result;
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }

  public newId(): string {
    return randomUUID();
  }

  public close(): void {
    this.sqlite.close();
  }
}

declare global {
  var __echoDbCache: Map<string, EchoDatabase> | undefined;
}

export function getDb(dbPath?: string): EchoDatabase {
  const target = dbPath ?? process.env.ECHO_DB_PATH ?? "./data/echo.db";
  if (target === ":memory:") {
    return new EchoDatabase(":memory:");
  }
  const resolved = path.resolve(target);
  if (!globalThis.__echoDbCache) {
    globalThis.__echoDbCache = new Map();
  }
  let instance = globalThis.__echoDbCache.get(resolved);
  if (!instance) {
    instance = new EchoDatabase(resolved);
    globalThis.__echoDbCache.set(resolved, instance);
  }
  return instance;
}
