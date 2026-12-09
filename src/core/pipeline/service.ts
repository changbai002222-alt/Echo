import type { EchoDatabase } from "@/db/client";
import type {
  ContentDraftRecord,
  DraftKind,
  DraftStatus,
  DraftTriggerType,
  LifecycleStatus,
  PlatformAccountRecord,
  PublishMode,
  StyleCalibrationRecord,
} from "@/db/types";
import type { AdapterRegistry } from "@/adapters/registry";
import type { PlatformAccountConfig } from "@/adapters/types";
import type { LLMProvider } from "@/core/llm";
import { GuardrailEngine } from "@/core/guardrails/engine";
import { MemoryService } from "@/core/memory/service";
import { buildGenerationPrompt } from "@/core/persona/prompt-builder";
import { PersonaService } from "@/core/persona/service";
import { RhythmEngine } from "@/core/rhythm/engine";

interface RawDraftRow {
  id: string;
  persona_id: string;
  platform_account_id: string;
  kind: DraftKind;
  trigger_type: DraftTriggerType;
  reply_to_external_id: string | null;
  recalled_memory_ids_json: string;
  generated_text: string;
  final_text: string;
  guardrail_status: "passed" | "blocked";
  guardrail_reason: string | null;
  status: DraftStatus;
  external_post_id: string | null;
  error_message: string | null;
  created_at: number;
  reviewed_at: number | null;
  published_at: number | null;
}

interface RawCalibrationRow {
  id: string;
  persona_id: string;
  draft_id: string;
  original_text: string;
  edited_text: string;
  created_at: number;
}

function mapDraft(row: RawDraftRow): ContentDraftRecord {
  let memIds: string[] = [];
  try {
    memIds = JSON.parse(row.recalled_memory_ids_json) as string[];
  } catch {
    memIds = [];
  }
  return {
    id: row.id,
    personaId: row.persona_id,
    platformAccountId: row.platform_account_id,
    kind: row.kind,
    triggerType: row.trigger_type,
    replyToExternalId: row.reply_to_external_id,
    recalledMemoryIds: memIds,
    generatedText: row.generated_text,
    finalText: row.final_text,
    guardrailStatus: row.guardrail_status,
    guardrailReason: row.guardrail_reason,
    status: row.status,
    externalPostId: row.external_post_id,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
    publishedAt: row.published_at,
  };
}

function toAdapterAccountConfig(account: PlatformAccountRecord): PlatformAccountConfig {
  return {
    id: account.id,
    personaId: account.personaId,
    adapterId: account.adapterId,
    accountLabel: account.accountLabel,
    config: account.config,
    credentialsRef: account.credentialsRef,
    lastCursor: account.lastCursor,
  };
}

export class EchoPipeline {
  public readonly personas: PersonaService;
  public readonly memories: MemoryService;
  public readonly guardrails: GuardrailEngine;
  public readonly rhythm: RhythmEngine;

  constructor(
    private readonly db: EchoDatabase,
    private readonly llm: LLMProvider,
    private readonly adapters: AdapterRegistry,
  ) {
    this.personas = new PersonaService(db);
    this.memories = new MemoryService(db);
    this.guardrails = new GuardrailEngine(db, llm);
    this.rhythm = new RhythmEngine(db);
  }

  public listDrafts(opts?: { personaId?: string; status?: DraftStatus }): ContentDraftRecord[] {
    const clauses: string[] = [];
    const params: Array<string> = [];
    if (opts?.personaId) {
      clauses.push("persona_id = ?");
      params.push(opts.personaId);
    }
    if (opts?.status) {
      clauses.push("status = ?");
      params.push(opts.status);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = this.db.sqlite
      .prepare(`SELECT * FROM content_drafts ${where} ORDER BY created_at DESC LIMIT 100`)
      .all(...params) as unknown as RawDraftRow[];
    return rows.map(mapDraft);
  }

  public getDraft(draftId: string): ContentDraftRecord | null {
    const row = this.db.sqlite
      .prepare("SELECT * FROM content_drafts WHERE id = ?")
      .get(draftId) as RawDraftRow | undefined;
    return row ? mapDraft(row) : null;
  }

  public listCalibrations(personaId: string, limit = 5): StyleCalibrationRecord[] {
    const rows = this.db.sqlite
      .prepare("SELECT * FROM style_calibrations WHERE persona_id = ? ORDER BY created_at DESC LIMIT ?")
      .all(personaId, limit) as unknown as RawCalibrationRow[];
    return rows.map((r) => ({
      id: r.id,
      personaId: r.persona_id,
      draftId: r.draft_id,
      originalText: r.original_text,
      editedText: r.edited_text,
      createdAt: r.created_at,
    }));
  }

  public resolvePublishMode(personaDefault: PublishMode, account: PlatformAccountRecord): PublishMode {
    return account.publishModeOverride !== "inherit" ? account.publishModeOverride : personaDefault;
  }

  public async generateDraft(input: {
    personaId: string;
    platformAccountId?: string;
    kind?: DraftKind;
    triggerType?: DraftTriggerType;
    topicHint?: string;
    replyToExternalId?: string;
    incomingComment?: { authorName: string; body: string };
    overrideText?: string;
  }): Promise<ContentDraftRecord> {
    const persona = this.personas.getPersona(input.personaId);
    if (!persona) {
      throw new Error(`人格档案不存在：${input.personaId}`);
    }
    if (persona.lifecycleStatus === "sealed") {
      throw new Error("该数字生命已永久封存（sealed），禁止生成新内容");
    }

    const accounts = this.personas.listPlatformAccounts(persona.id);
    const account = input.platformAccountId
      ? accounts.find((a) => a.id === input.platformAccountId)
      : accounts.find((a) => a.enabled) ?? accounts[0];
    if (!account) {
      throw new Error("未找到可用的平台适配器账号");
    }

    const kind: DraftKind = input.kind ?? "post";
    const triggerType: DraftTriggerType = input.triggerType ?? "manual";
    const todayMmDd = new Date().toISOString().slice(5, 10);
    const recallSeed = input.incomingComment?.body || input.topicHint || persona.traits.favoriteTopics.join(" ");
    const recalled = this.memories.recallMemories(persona.id, recallSeed, todayMmDd, 5);
    const calibrations = this.listCalibrations(persona.id, 3);

    const prompt = buildGenerationPrompt({
      persona,
      memories: recalled,
      calibrations,
      kind,
      topicHint: input.topicHint,
      incomingComment: input.incomingComment,
    });

    const generatedText =
      input.overrideText?.trim() ||
      (await this.llm.generateText({
        systemPrompt: prompt.systemPrompt,
        userPrompt: prompt.userPrompt,
      }));

    const guard = await this.guardrails.evaluate({
      personaId: persona.id,
      lifecycleStatus: persona.lifecycleStatus,
      text: generatedText,
    });

    const adapter = this.adapters.get(account.adapterId);
    const maxLen = account.config.maxTextLength ?? adapter.capabilities.maxTextLength;
    const finalText = this.guardrails.applyDisclosure(generatedText, persona.disclosureTemplate, {
      appendDisclosure: account.config.appendDisclosure,
      maxTextLength: maxLen,
    });

    const draftId = this.db.newId();
    const now = Date.now();
    const initialStatus: DraftStatus = !guard.passed ? "blocked" : "pending_review";

    this.db.sqlite
      .prepare(
        `INSERT INTO content_drafts
         (id, persona_id, platform_account_id, kind, trigger_type, reply_to_external_id,
          recalled_memory_ids_json, generated_text, final_text, guardrail_status, guardrail_reason,
          status, external_post_id, error_message, created_at, reviewed_at, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, NULL, NULL)`,
      )
      .run(
        draftId,
        persona.id,
        account.id,
        kind,
        triggerType,
        input.replyToExternalId ?? null,
        JSON.stringify(recalled.map((m) => m.id)),
        generatedText,
        finalText,
        guard.passed ? "passed" : "blocked",
        guard.reason ?? null,
        initialStatus,
        now,
      );

    const created = this.getDraft(draftId)!;
    if (!guard.passed) {
      return created;
    }

    const mode = this.resolvePublishMode(persona.defaultPublishMode, account);
    if (mode === "auto" && account.enabled && persona.lifecycleStatus === "active") {
      return this.publishDraft(created.id);
    }
    return created;
  }

  public async publishDraft(draftId: string): Promise<ContentDraftRecord> {
    const draft = this.getDraft(draftId);
    if (!draft) throw new Error(`草稿不存在：${draftId}`);
    if (draft.status === "blocked") {
      throw new Error("未通过安全护栏的内容禁止发布");
    }
    const persona = this.personas.getPersona(draft.personaId);
    if (!persona || persona.lifecycleStatus === "sealed") {
      throw new Error("人格已封存，禁止发布");
    }
    const account = this.personas.getPlatformAccount(draft.platformAccountId);
    if (!account) throw new Error("平台账号不存在");

    const adapter = this.adapters.get(account.adapterId);
    const adapterAccount = toAdapterAccountConfig(account);

    try {
      const result =
        draft.kind === "reply" && draft.replyToExternalId
          ? await adapter.replyToEvent({
              externalEventId: draft.replyToExternalId,
              text: draft.finalText,
              account: adapterAccount,
              draftId: draft.id,
            })
          : await adapter.publishPost({
              text: draft.finalText,
              account: adapterAccount,
              draftId: draft.id,
            });

      const now = Date.now();
      this.db.sqlite
        .prepare(
          `UPDATE content_drafts
           SET status = 'published', external_post_id = ?, error_message = NULL, published_at = ?
           WHERE id = ?`,
        )
        .run(result.externalId, now, draft.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.db.sqlite
        .prepare(
          `UPDATE content_drafts
           SET status = 'publish_failed', error_message = ?
           WHERE id = ?`,
        )
        .run(msg, draft.id);
    }

    return this.getDraft(draft.id)!;
  }

  public async decideDraft(input: {
    draftId: string;
    action: "approve" | "edit_approve" | "reject" | "retry";
    editedText?: string;
  }): Promise<ContentDraftRecord> {
    const draft = this.getDraft(input.draftId);
    if (!draft) throw new Error(`草稿不存在：${input.draftId}`);

    const persona = this.personas.getPersona(draft.personaId);
    if (!persona) throw new Error("关联人格不存在");
    if (persona.lifecycleStatus === "sealed" && input.action !== "reject") {
      throw new Error("人格已永久封存（sealed），仅可拒绝或归档，不可发布");
    }

    const now = Date.now();
    if (input.action === "reject") {
      this.db.sqlite
        .prepare("UPDATE content_drafts SET status = 'rejected', reviewed_at = ? WHERE id = ?")
        .run(now, draft.id);
      return this.getDraft(draft.id)!;
    }

    if (input.action === "retry") {
      if (draft.status !== "publish_failed") {
        throw new Error("仅 publish_failed 状态的草稿可重试");
      }
      return this.publishDraft(draft.id);
    }

    if (input.action === "edit_approve") {
      const nextRaw = input.editedText?.trim() ?? "";
      if (!nextRaw) throw new Error("修改后的文本不能为空");

      const guard = await this.guardrails.evaluate({
        personaId: persona.id,
        lifecycleStatus: persona.lifecycleStatus,
        text: nextRaw,
      });
      if (!guard.passed) {
        this.db.sqlite
          .prepare(
            `UPDATE content_drafts
             SET final_text = ?, guardrail_status = 'blocked', guardrail_reason = ?, status = 'blocked', reviewed_at = ?
             WHERE id = ?`,
          )
          .run(nextRaw, guard.reason ?? "触及安全规则", now, draft.id);
        return this.getDraft(draft.id)!;
      }

      const account = this.personas.getPlatformAccount(draft.platformAccountId)!;
      const adapter = this.adapters.get(account.adapterId);
      const nextFinal = this.guardrails.applyDisclosure(nextRaw, persona.disclosureTemplate, {
        appendDisclosure: account.config.appendDisclosure,
        maxTextLength: account.config.maxTextLength ?? adapter.capabilities.maxTextLength,
      });

      this.db.transaction(() => {
        this.db.sqlite
          .prepare(
            `UPDATE content_drafts
             SET final_text = ?, status = 'edited', reviewed_at = ?
             WHERE id = ?`,
          )
          .run(nextFinal, now, draft.id);

        this.db.sqlite
          .prepare(
            `INSERT INTO style_calibrations (id, persona_id, draft_id, original_text, edited_text, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(this.db.newId(), persona.id, draft.id, draft.generatedText, nextFinal, now);
      });

      return this.publishDraft(draft.id);
    }

    // approve
    if (draft.guardrailStatus === "blocked" || draft.status === "blocked") {
      throw new Error("已被安全护栏拦截的草稿禁止直接批准发布");
    }
    this.db.sqlite
      .prepare("UPDATE content_drafts SET status = 'approved', reviewed_at = ? WHERE id = ?")
      .run(now, draft.id);
    return this.publishDraft(draft.id);
  }

  public transitionLifecycle(
    personaId: string,
    targetStatus: LifecycleStatus,
    confirmSeal?: boolean,
  ): { personaId: string; lifecycleStatus: LifecycleStatus; rejectedDraftCount: number } {
    const persona = this.personas.getPersona(personaId);
    if (!persona) throw new Error(`人格档案不存在：${personaId}`);

    if (persona.lifecycleStatus === "sealed" && targetStatus !== "sealed") {
      throw new Error("该数字生命已永久封存（sealed），不可逆恢复为活跃或暂停状态");
    }
    if (targetStatus === "sealed" && !confirmSeal) {
      throw new Error("执行永久封存（sealed）必须显式确认");
    }

    const now = Date.now();
    let rejectedDraftCount = 0;

    this.db.transaction(() => {
      this.db.sqlite
        .prepare("UPDATE personas SET lifecycle_status = ?, updated_at = ? WHERE id = ?")
        .run(targetStatus, now, personaId);

      if (targetStatus === "sealed") {
        const res = this.db.sqlite
          .prepare(
            `UPDATE content_drafts
             SET status = 'rejected', guardrail_reason = 'persona_sealed', reviewed_at = ?
             WHERE persona_id = ? AND status IN ('pending_review', 'approved', 'edited', 'publish_failed')`,
          )
          .run(now, personaId);
        rejectedDraftCount = Number(res.changes ?? 0);

        this.db.sqlite
          .prepare("UPDATE platform_accounts SET enabled = 0 WHERE persona_id = ?")
          .run(personaId);
      }
    });

    return {
      personaId,
      lifecycleStatus: targetStatus,
      rejectedDraftCount,
    };
  }

  public async runTick(opts?: {
    personaId?: string;
    forcePost?: boolean;
    now?: Date;
  }): Promise<{
    processedPersonas: number;
    draftsCreated: number;
    repliesCreated: number;
    ticks: Array<{ personaId: string; tickType: string; outcome: string; detail?: string }>;
  }> {
    const now = opts?.now ?? new Date();
    const list = opts?.personaId
      ? [this.personas.getPersona(opts.personaId)].filter((p): p is NonNullable<typeof p> => Boolean(p))
      : this.personas.listPersonas();

    let draftsCreated = 0;
    let repliesCreated = 0;
    const ticks: Array<{ personaId: string; tickType: string; outcome: string; detail?: string }> = [];

    for (const persona of list) {
      // 1. Rhythm post check
      const decision = this.rhythm.evaluate(persona, { now, force: opts?.forcePost });
      const postTickId = opts?.forcePost
        ? `force:${persona.id}:${now.getTime()}:${this.db.newId().slice(0, 6)}`
        : `rhythm:${persona.id}:${decision.slotKey}`;

      const existingTick = this.db.sqlite
        .prepare("SELECT id FROM worker_ticks WHERE id = ?")
        .get(postTickId) as { id: string } | undefined;

      if (!existingTick) {
        let outcome = decision.reason;
        let detail: string | undefined;

        if (decision.shouldPost) {
          try {
            const draft = await this.generateDraft({
              personaId: persona.id,
              kind: "post",
              triggerType: decision.triggerType,
              topicHint: decision.topicHint,
            });
            draftsCreated += 1;
            outcome = draft.status === "published" ? "published" : "created_draft";
            detail = `draft=${draft.id}`;
          } catch (err) {
            outcome = "error";
            detail = err instanceof Error ? err.message : String(err);
          }
        }

        this.db.sqlite
          .prepare(
            `INSERT OR IGNORE INTO worker_ticks (id, persona_id, tick_type, outcome, detail, created_at)
             VALUES (?, ?, 'rhythm_post', ?, ?, ?)`,
          )
          .run(postTickId, persona.id, outcome, detail ?? null, now.getTime());
        ticks.push({ personaId: persona.id, tickType: "rhythm_post", outcome, detail });
      }

      // 2. Poll incoming events for active personas
      if (persona.lifecycleStatus !== "active") continue;

      const accounts = this.personas
        .listPlatformAccounts(persona.id)
        .filter((a) => a.enabled);

      for (const account of accounts) {
        const adapter = this.adapters.get(account.adapterId);
        if (!adapter.capabilities.canPollComments || !adapter.capabilities.canReply) continue;

        const polled = await adapter.fetchIncomingEvents(toAdapterAccountConfig(account), account.lastCursor);
        if (polled.events.length > 0) {
          for (const ev of polled.events) {
            // Avoid duplicate draft for same external event
            const dup = this.db.sqlite
              .prepare("SELECT id FROM content_drafts WHERE platform_account_id = ? AND reply_to_external_id = ?")
              .get(account.id, ev.externalEventId) as { id: string } | undefined;
            if (dup) continue;

            await this.generateDraft({
              personaId: persona.id,
              platformAccountId: account.id,
              kind: "reply",
              triggerType: "incoming_comment",
              replyToExternalId: ev.externalEventId,
              incomingComment: {
                authorName: ev.authorName,
                body: ev.body,
              },
            });
            repliesCreated += 1;
          }
          if (polled.nextCursor) {
            this.personas.updatePlatformAccount(account.id, { lastCursor: polled.nextCursor });
          }
        }
      }
    }

    return {
      processedPersonas: list.length,
      draftsCreated,
      repliesCreated,
      ticks,
    };
  }
}
