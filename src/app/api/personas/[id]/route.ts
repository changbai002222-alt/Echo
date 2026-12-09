import { z } from "zod";
import { getEchoRuntime } from "@/core/context";
import { apiError, apiOk } from "../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PatchPersonaSchema = z.object({
  name: z.string().min(1).max(60).optional(),
  relationLabel: z.string().min(1).max(40).optional(),
  bio: z.string().min(1).max(2000).optional(),
  defaultPublishMode: z.enum(["review", "auto"]).optional(),
  disclosureTemplate: z.string().min(1).max(80).optional(),
  traits: z
    .object({
      personalityKeywords: z.array(z.string()).optional(),
      warmthLevel: z.enum(["gentle", "humorous", "calm", "warm"]).optional(),
      talkativeness: z.enum(["concise", "balanced", "chatty"]).optional(),
      values: z.array(z.string()).optional(),
      favoriteTopics: z.array(z.string()).optional(),
    })
    .optional(),
  style: z
    .object({
      catchphrases: z.array(z.string()).optional(),
      sentenceLength: z.enum(["short", "medium", "long"]).optional(),
      useEmoji: z.boolean().optional(),
      punctuationHabit: z.string().optional(),
      sampleUtterances: z.array(z.string()).optional(),
    })
    .optional(),
  rhythm: z
    .object({
      timezone: z.string().optional(),
      activeWindows: z.array(z.object({ start: z.string(), end: z.string() })).optional(),
      maxPostsPerWeek: z.number().int().min(1).max(30).optional(),
      minCooldownMinutes: z.number().int().min(5).max(10080).optional(),
      anniversaries: z.array(z.object({ date: z.string(), label: z.string() })).optional(),
    })
    .optional(),
});

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const rt = getEchoRuntime();
    const persona = rt.pipeline.personas.getPersona(id);
    if (!persona) {
      return apiError(new Error("人格档案不存在"), 404);
    }
    const accounts = rt.pipeline.personas.listPlatformAccounts(id);
    const rules = rt.pipeline.guardrails.listRules(id);
    const memories = rt.pipeline.memories.listMemories(id);
    const calibrations = rt.pipeline.listCalibrations(id, 5);
    return apiOk({ persona, accounts, rules, memories, calibrations });
  } catch (err) {
    return apiError(err, 500);
  }
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const patch = PatchPersonaSchema.parse(await req.json());
    const rt = getEchoRuntime();
    const persona = rt.pipeline.personas.updatePersona(id, patch);
    return apiOk({ persona });
  } catch (err) {
    return apiError(err);
  }
}
