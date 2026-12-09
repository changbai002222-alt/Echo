import { z } from "zod";
import { getEchoRuntime } from "@/core/context";
import { apiError, apiOk } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreatePersonaSchema = z.object({
  name: z.string().min(1, "请填写逝者称呼").max(60),
  relationLabel: z.string().min(1, "请填写关系").max(40),
  bio: z.string().min(1, "请填写生前简介").max(2000),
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

export async function GET() {
  try {
    const rt = getEchoRuntime();
    const personas = rt.pipeline.personas.listPersonas();
    return apiOk({ personas });
  } catch (err) {
    return apiError(err, 500);
  }
}

export async function POST(req: Request) {
  try {
    const body = CreatePersonaSchema.parse(await req.json());
    const rt = getEchoRuntime();
    const result = rt.pipeline.personas.createPersona(body);
    return apiOk(result, 201);
  } catch (err) {
    return apiError(err);
  }
}
