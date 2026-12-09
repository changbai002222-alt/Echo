import type { EchoDatabase } from "@/db/client";
import type {
  LifecycleStatus,
  PersonaRecord,
  PersonaRhythm,
  PersonaStyle,
  PersonaTraits,
  PlatformAccountConfigJson,
  PlatformAccountRecord,
  PlatformPublishMode,
  PublishMode,
} from "@/db/types";

interface RawPersonaRow {
  id: string;
  name: string;
  relation_label: string;
  bio: string;
  traits_json: string;
  style_json: string;
  rhythm_json: string;
  default_publish_mode: PublishMode;
  lifecycle_status: LifecycleStatus;
  disclosure_template: string;
  created_at: number;
  updated_at: number;
}

interface RawAccountRow {
  id: string;
  persona_id: string;
  adapter_id: string;
  account_label: string;
  publish_mode_override: PlatformPublishMode;
  config_json: string;
  credentials_ref: string | null;
  last_cursor: string | null;
  enabled: number;
  created_at: number;
}

function safeJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const DEFAULT_TRAITS: PersonaTraits = {
  personalityKeywords: ["温和", "念旧", "细心"],
  warmthLevel: "warm",
  talkativeness: "balanced",
  values: ["珍惜家人", "好好吃饭", "认真生活"],
  favoriteTopics: ["茶饮日常", "季节变化", "旧日趣事"],
};

export const DEFAULT_STYLE: PersonaStyle = {
  catchphrases: ["慢慢来，别着急"],
  sentenceLength: "medium",
  useEmoji: false,
  punctuationHabit: "习惯使用中文逗号与句号，偶尔用省略号",
  sampleUtterances: [],
};

export const DEFAULT_RHYTHM: PersonaRhythm = {
  timezone: "Asia/Shanghai",
  activeWindows: [
    { start: "07:30", end: "10:00" },
    { start: "19:30", end: "22:30" },
  ],
  maxPostsPerWeek: 3,
  minCooldownMinutes: 360,
  anniversaries: [],
};

function mapPersona(row: RawPersonaRow): PersonaRecord {
  return {
    id: row.id,
    name: row.name,
    relationLabel: row.relation_label,
    bio: row.bio,
    traits: safeJson(row.traits_json, DEFAULT_TRAITS),
    style: safeJson(row.style_json, DEFAULT_STYLE),
    rhythm: safeJson(row.rhythm_json, DEFAULT_RHYTHM),
    defaultPublishMode: row.default_publish_mode,
    lifecycleStatus: row.lifecycle_status,
    disclosureTemplate: row.disclosure_template,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAccount(row: RawAccountRow): PlatformAccountRecord {
  return {
    id: row.id,
    personaId: row.persona_id,
    adapterId: row.adapter_id,
    accountLabel: row.account_label,
    publishModeOverride: row.publish_mode_override,
    config: safeJson<PlatformAccountConfigJson>(row.config_json, {
      appendDisclosure: true,
      maxTextLength: 1000,
    }),
    credentialsRef: row.credentials_ref,
    lastCursor: row.last_cursor,
    enabled: row.enabled === 1,
    createdAt: row.created_at,
  };
}

export class PersonaService {
  constructor(private readonly db: EchoDatabase) {}

  public listPersonas(): PersonaRecord[] {
    const rows = this.db.sqlite
      .prepare("SELECT * FROM personas ORDER BY created_at DESC")
      .all() as unknown as RawPersonaRow[];
    return rows.map(mapPersona);
  }

  public getPersona(id: string): PersonaRecord | null {
    const row = this.db.sqlite
      .prepare("SELECT * FROM personas WHERE id = ?")
      .get(id) as RawPersonaRow | undefined;
    return row ? mapPersona(row) : null;
  }

  public createPersona(input: {
    name: string;
    relationLabel: string;
    bio: string;
    traits?: Partial<PersonaTraits>;
    style?: Partial<PersonaStyle>;
    rhythm?: Partial<PersonaRhythm>;
    defaultPublishMode?: PublishMode;
    disclosureTemplate?: string;
  }): { persona: PersonaRecord; defaultAccount: PlatformAccountRecord } {
    const id = this.db.newId();
    const accountId = this.db.newId();
    const now = Date.now();

    const traits: PersonaTraits = { ...DEFAULT_TRAITS, ...input.traits };
    const style: PersonaStyle = { ...DEFAULT_STYLE, ...input.style };
    const rhythm: PersonaRhythm = { ...DEFAULT_RHYTHM, ...input.rhythm };
    const defaultPublishMode: PublishMode = input.defaultPublishMode ?? "review";
    const disclosureTemplate = (input.disclosureTemplate ?? "Echo · 数字回响").trim() || "Echo · 数字回响";
    const accountConfig: PlatformAccountConfigJson = { appendDisclosure: true, maxTextLength: 1000 };

    this.db.transaction(() => {
      this.db.sqlite
        .prepare(
          `INSERT INTO personas
           (id, name, relation_label, bio, traits_json, style_json, rhythm_json,
            default_publish_mode, lifecycle_status, disclosure_template, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
        )
        .run(
          id,
          input.name.trim(),
          input.relationLabel.trim(),
          input.bio.trim(),
          JSON.stringify(traits),
          JSON.stringify(style),
          JSON.stringify(rhythm),
          defaultPublishMode,
          disclosureTemplate,
          now,
          now,
        );

      this.db.sqlite
        .prepare(
          `INSERT INTO platform_accounts
           (id, persona_id, adapter_id, account_label, publish_mode_override, config_json, credentials_ref, last_cursor, enabled, created_at)
           VALUES (?, ?, 'sandbox', '本地沙盒社交空间', 'inherit', ?, NULL, '0', 1, ?)`,
        )
        .run(accountId, id, JSON.stringify(accountConfig), now);
    });

    return {
      persona: {
        id,
        name: input.name.trim(),
        relationLabel: input.relationLabel.trim(),
        bio: input.bio.trim(),
        traits,
        style,
        rhythm,
        defaultPublishMode,
        lifecycleStatus: "active",
        disclosureTemplate,
        createdAt: now,
        updatedAt: now,
      },
      defaultAccount: {
        id: accountId,
        personaId: id,
        adapterId: "sandbox",
        accountLabel: "本地沙盒社交空间",
        publishModeOverride: "inherit",
        config: accountConfig,
        credentialsRef: null,
        lastCursor: "0",
        enabled: true,
        createdAt: now,
      },
    };
  }

  public updatePersona(
    id: string,
    patch: {
      name?: string;
      relationLabel?: string;
      bio?: string;
      traits?: Partial<PersonaTraits>;
      style?: Partial<PersonaStyle>;
      rhythm?: Partial<PersonaRhythm>;
      defaultPublishMode?: PublishMode;
      disclosureTemplate?: string;
    },
  ): PersonaRecord {
    const existing = this.getPersona(id);
    if (!existing) {
      throw new Error(`人格档案不存在：${id}`);
    }
    if (existing.lifecycleStatus === "sealed") {
      throw new Error("该人格已永久封存（sealed），不允许再修改设定");
    }

    const updated: PersonaRecord = {
      ...existing,
      name: patch.name?.trim() ?? existing.name,
      relationLabel: patch.relationLabel?.trim() ?? existing.relationLabel,
      bio: patch.bio?.trim() ?? existing.bio,
      traits: patch.traits ? { ...existing.traits, ...patch.traits } : existing.traits,
      style: patch.style ? { ...existing.style, ...patch.style } : existing.style,
      rhythm: patch.rhythm ? { ...existing.rhythm, ...patch.rhythm } : existing.rhythm,
      defaultPublishMode: patch.defaultPublishMode ?? existing.defaultPublishMode,
      disclosureTemplate: patch.disclosureTemplate?.trim() || existing.disclosureTemplate,
      updatedAt: Date.now(),
    };

    this.db.sqlite
      .prepare(
        `UPDATE personas
         SET name = ?, relation_label = ?, bio = ?, traits_json = ?, style_json = ?, rhythm_json = ?,
             default_publish_mode = ?, disclosure_template = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        updated.name,
        updated.relationLabel,
        updated.bio,
        JSON.stringify(updated.traits),
        JSON.stringify(updated.style),
        JSON.stringify(updated.rhythm),
        updated.defaultPublishMode,
        updated.disclosureTemplate,
        updated.updatedAt,
        id,
      );

    return updated;
  }

  public listPlatformAccounts(personaId?: string): PlatformAccountRecord[] {
    const rows = personaId
      ? (this.db.sqlite
          .prepare("SELECT * FROM platform_accounts WHERE persona_id = ? ORDER BY created_at ASC")
          .all(personaId) as unknown as RawAccountRow[])
      : (this.db.sqlite
          .prepare("SELECT * FROM platform_accounts ORDER BY created_at ASC")
          .all() as unknown as RawAccountRow[]);
    return rows.map(mapAccount);
  }

  public getPlatformAccount(accountId: string): PlatformAccountRecord | null {
    const row = this.db.sqlite
      .prepare("SELECT * FROM platform_accounts WHERE id = ?")
      .get(accountId) as RawAccountRow | undefined;
    return row ? mapAccount(row) : null;
  }

  public updatePlatformAccount(
    accountId: string,
    patch: { publishModeOverride?: PlatformPublishMode; enabled?: boolean; lastCursor?: string },
  ): PlatformAccountRecord {
    const existing = this.getPlatformAccount(accountId);
    if (!existing) throw new Error(`平台账号不存在：${accountId}`);
    const nextMode = patch.publishModeOverride ?? existing.publishModeOverride;
    const nextEnabled = patch.enabled !== undefined ? patch.enabled : existing.enabled;
    const nextCursor = patch.lastCursor !== undefined ? patch.lastCursor : existing.lastCursor;

    this.db.sqlite
      .prepare(
        `UPDATE platform_accounts
         SET publish_mode_override = ?, enabled = ?, last_cursor = ?
         WHERE id = ?`,
      )
      .run(nextMode, nextEnabled ? 1 : 0, nextCursor, accountId);

    return {
      ...existing,
      publishModeOverride: nextMode,
      enabled: nextEnabled,
      lastCursor: nextCursor,
    };
  }
}
