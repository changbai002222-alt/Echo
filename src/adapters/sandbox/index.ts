import type { EchoDatabase } from "@/db/client";
import type { SandboxTimelineRecord } from "@/db/types";
import type { IncomingComment, PlatformAccountConfig, PlatformAdapter } from "../types";

interface RawTimelineRow {
  id: string;
  platform_account_id: string;
  parent_id: string | null;
  author_role: "echo" | "visitor";
  author_name: string;
  body: string;
  draft_id: string | null;
  created_at: number;
}

function mapTimeline(row: RawTimelineRow): SandboxTimelineRecord {
  return {
    id: row.id,
    platformAccountId: row.platform_account_id,
    parentId: row.parent_id,
    authorRole: row.author_role,
    authorName: row.author_name,
    body: row.body,
    draftId: row.draft_id,
    createdAt: row.created_at,
  };
}

export class SandboxAdapter implements PlatformAdapter {
  public readonly id = "sandbox";
  public readonly displayName = "本地沙盒社交空间";
  public readonly capabilities = {
    canPost: true,
    canReply: true,
    canPollComments: true,
    maxTextLength: 1000,
  };

  constructor(private readonly db: EchoDatabase) {}

  public async healthCheck(account: PlatformAccountConfig): Promise<{ ok: boolean; detail?: string }> {
    const row = this.db.sqlite
      .prepare("SELECT name FROM personas WHERE id = ?")
      .get(account.personaId) as { name: string } | undefined;
    if (!row) {
      return { ok: false, detail: "关联人格不存在" };
    }
    return { ok: true, detail: `本地沙盒就绪（${row.name}）` };
  }

  public async publishPost(input: {
    text: string;
    account: PlatformAccountConfig;
    draftId?: string | null;
  }): Promise<{ externalId: string; url?: string }> {
    const persona = this.db.sqlite
      .prepare("SELECT name, relation_label FROM personas WHERE id = ?")
      .get(input.account.personaId) as { name: string; relation_label: string } | undefined;

    const id = this.db.newId();
    const now = Date.now();
    const authorName = persona ? `${persona.name}` : input.account.accountLabel;

    this.db.sqlite
      .prepare(
        `INSERT INTO sandbox_timeline
         (id, platform_account_id, parent_id, author_role, author_name, body, draft_id, created_at)
         VALUES (?, ?, NULL, 'echo', ?, ?, ?, ?)`,
      )
      .run(id, input.account.id, authorName, input.text, input.draftId ?? null, now);

    return { externalId: id, url: `/timeline?post=${id}` };
  }

  public async fetchIncomingEvents(
    account: PlatformAccountConfig,
    sinceCursor?: string | null,
  ): Promise<{ events: IncomingComment[]; nextCursor?: string }> {
    const cursorTs = Number(sinceCursor ?? account.lastCursor ?? "0") || 0;
    const rows = this.db.sqlite
      .prepare(
        `SELECT * FROM sandbox_timeline
         WHERE platform_account_id = ?
           AND author_role = 'visitor'
           AND parent_id IS NOT NULL
           AND created_at > ?
         ORDER BY created_at ASC
         LIMIT 20`,
      )
      .all(account.id, cursorTs) as unknown as RawTimelineRow[];

    const events: IncomingComment[] = rows.map((r) => ({
      externalEventId: r.id,
      parentExternalPostId: r.parent_id as string,
      authorName: r.author_name,
      body: r.body,
      createdAt: r.created_at,
    }));

    const maxTs = rows.reduce((acc, r) => Math.max(acc, r.created_at), cursorTs);
    return {
      events,
      nextCursor: String(maxTs),
    };
  }

  public async replyToEvent(input: {
    externalEventId: string;
    text: string;
    account: PlatformAccountConfig;
    draftId?: string | null;
  }): Promise<{ externalId: string }> {
    const comment = this.db.sqlite
      .prepare("SELECT parent_id, author_name FROM sandbox_timeline WHERE id = ? AND platform_account_id = ?")
      .get(input.externalEventId, input.account.id) as { parent_id: string | null; author_name: string } | undefined;

    if (!comment || !comment.parent_id) {
      throw new Error(`未找到沙盒访客留言：${input.externalEventId}`);
    }

    const persona = this.db.sqlite
      .prepare("SELECT name FROM personas WHERE id = ?")
      .get(input.account.personaId) as { name: string } | undefined;

    const id = this.db.newId();
    const now = Date.now();
    const replyBody = input.text.startsWith("@") ? input.text : `回复 @${comment.author_name}：${input.text}`;

    this.db.sqlite
      .prepare(
        `INSERT INTO sandbox_timeline
         (id, platform_account_id, parent_id, author_role, author_name, body, draft_id, created_at)
         VALUES (?, ?, ?, 'echo', ?, ?, ?, ?)`,
      )
      .run(id, input.account.id, comment.parent_id, persona?.name ?? input.account.accountLabel, replyBody, input.draftId ?? null, now);

    return { externalId: id };
  }

  public listTimeline(platformAccountId: string): SandboxTimelineRecord[] {
    const rows = this.db.sqlite
      .prepare(
        `SELECT * FROM sandbox_timeline
         WHERE platform_account_id = ?
         ORDER BY created_at DESC
         LIMIT 200`,
      )
      .all(platformAccountId) as unknown as RawTimelineRow[];
    return rows.map(mapTimeline);
  }

  public addVisitorComment(input: {
    platformAccountId: string;
    parentId: string;
    authorName: string;
    body: string;
  }): SandboxTimelineRecord {
    const parent = this.db.sqlite
      .prepare("SELECT id FROM sandbox_timeline WHERE id = ? AND platform_account_id = ? AND parent_id IS NULL")
      .get(input.parentId, input.platformAccountId) as { id: string } | undefined;
    if (!parent) {
      throw new Error("目标动态不存在");
    }
    const id = this.db.newId();
    const now = Date.now();
    const authorName = input.authorName.trim() || "亲友";
    const body = input.body.trim();
    if (!body) {
      throw new Error("留言内容不能为空");
    }
    this.db.sqlite
      .prepare(
        `INSERT INTO sandbox_timeline
         (id, platform_account_id, parent_id, author_role, author_name, body, draft_id, created_at)
         VALUES (?, ?, ?, 'visitor', ?, ?, NULL, ?)`,
      )
      .run(id, input.platformAccountId, input.parentId, authorName, body, now);

    return {
      id,
      platformAccountId: input.platformAccountId,
      parentId: input.parentId,
      authorRole: "visitor",
      authorName,
      body,
      draftId: null,
      createdAt: now,
    };
  }
}
