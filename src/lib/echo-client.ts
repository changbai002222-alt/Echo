import type {
  ContentDraftRecord,
  CorpusSourceRecord,
  GuardrailRuleRecord,
  MemoryRecord,
  PersonaRecord,
  PlatformAccountRecord,
  SandboxTimelineRecord,
} from "@/db/types";

export type {
  ContentDraftRecord,
  CorpusSourceRecord,
  GuardrailRuleRecord,
  MemoryRecord,
  PersonaRecord,
  PlatformAccountRecord,
  SandboxTimelineRecord,
};

export interface HealthResponse {
  ok: boolean;
  dbPath: string;
  llmProvider: "mock" | "openai_compatible";
  llmModel: string;
  isMockLlm: boolean;
  personaCount: number;
  lastTick: { id: string; outcome: string; created_at: number } | null;
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data;
}
