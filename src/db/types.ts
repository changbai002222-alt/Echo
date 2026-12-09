export type PublishMode = "review" | "auto";
export type PlatformPublishMode = "inherit" | PublishMode;
export type LifecycleStatus = "active" | "paused" | "sealed";
export type CorpusSourceType = "chat_log" | "diary" | "social_post" | "other";
export type CorpusStatus = "imported" | "extracted" | "confirmed";
export type GuardrailRuleType = "system_hardline" | "forbidden_keyword" | "forbidden_topic";
export type DraftKind = "post" | "reply";
export type DraftTriggerType = "rhythm_daily" | "anniversary" | "incoming_comment" | "manual";
export type GuardrailStatus = "passed" | "blocked";
export type DraftStatus =
  | "pending_review"
  | "approved"
  | "edited"
  | "rejected"
  | "published"
  | "publish_failed"
  | "blocked";
export type SandboxAuthorRole = "echo" | "visitor";
export type WorkerTickType = "rhythm_post" | "poll_events";

export interface PersonaTraits {
  personalityKeywords: string[];
  warmthLevel: "gentle" | "humorous" | "calm" | "warm";
  talkativeness: "concise" | "balanced" | "chatty";
  values: string[];
  favoriteTopics: string[];
}

export interface PersonaStyle {
  catchphrases: string[];
  sentenceLength: "short" | "medium" | "long";
  useEmoji: boolean;
  punctuationHabit: string;
  sampleUtterances: string[];
}

export interface ActiveWindow {
  start: string; // HH:mm
  end: string; // HH:mm
}

export interface AnniversaryItem {
  date: string; // MM-DD
  label: string;
}

export interface PersonaRhythm {
  timezone: string;
  activeWindows: ActiveWindow[];
  maxPostsPerWeek: number;
  minCooldownMinutes: number;
  anniversaries: AnniversaryItem[];
}

export interface PersonaRecord {
  id: string;
  name: string;
  relationLabel: string;
  bio: string;
  traits: PersonaTraits;
  style: PersonaStyle;
  rhythm: PersonaRhythm;
  defaultPublishMode: PublishMode;
  lifecycleStatus: LifecycleStatus;
  disclosureTemplate: string;
  createdAt: number;
  updatedAt: number;
}

export interface ExtractedMemoryCandidate {
  content: string;
  tags: string[];
  eventDate?: string | null;
  importance: number;
}

export interface ExtractedCorpusResult {
  suggestedCatchphrases: string[];
  suggestedTopics: string[];
  sampleUtterances: string[];
  memoryCandidates: ExtractedMemoryCandidate[];
}

export interface CorpusSourceRecord {
  id: string;
  personaId: string;
  title: string;
  sourceType: CorpusSourceType;
  rawText: string;
  extracted: ExtractedCorpusResult | null;
  status: CorpusStatus;
  createdAt: number;
}

export interface MemoryRecord {
  id: string;
  personaId: string;
  sourceId: string | null;
  content: string;
  tags: string[];
  eventDate: string | null;
  importance: number;
  isConfirmed: boolean;
  createdAt: number;
}

export interface GuardrailRuleRecord {
  id: string;
  personaId: string | null;
  ruleType: GuardrailRuleType;
  pattern: string;
  isSystem: boolean;
  enabled: boolean;
  createdAt: number;
}

export interface PlatformAccountConfigJson {
  appendDisclosure?: boolean;
  maxTextLength?: number;
}

export interface PlatformAccountRecord {
  id: string;
  personaId: string;
  adapterId: string;
  accountLabel: string;
  publishModeOverride: PlatformPublishMode;
  config: PlatformAccountConfigJson;
  credentialsRef: string | null;
  lastCursor: string | null;
  enabled: boolean;
  createdAt: number;
}

export interface ContentDraftRecord {
  id: string;
  personaId: string;
  platformAccountId: string;
  kind: DraftKind;
  triggerType: DraftTriggerType;
  replyToExternalId: string | null;
  recalledMemoryIds: string[];
  generatedText: string;
  finalText: string;
  guardrailStatus: GuardrailStatus;
  guardrailReason: string | null;
  status: DraftStatus;
  externalPostId: string | null;
  errorMessage: string | null;
  createdAt: number;
  reviewedAt: number | null;
  publishedAt: number | null;
}

export interface SandboxTimelineRecord {
  id: string;
  platformAccountId: string;
  parentId: string | null;
  authorRole: SandboxAuthorRole;
  authorName: string;
  body: string;
  draftId: string | null;
  createdAt: number;
}

export interface StyleCalibrationRecord {
  id: string;
  personaId: string;
  draftId: string;
  originalText: string;
  editedText: string;
  createdAt: number;
}

export interface WorkerTickRecord {
  id: string;
  personaId: string;
  tickType: WorkerTickType;
  outcome: string;
  detail: string | null;
  createdAt: number;
}
