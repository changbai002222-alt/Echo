import { z } from "zod";
import { getEchoRuntime } from "@/core/context";
import { apiError, apiOk } from "../../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CorpusSchema = z.object({
  title: z.string().min(1).max(120),
  sourceType: z.enum(["chat_log", "diary", "social_post", "other"]).default("other"),
  rawText: z.string().min(10, "语料内容至少 10 个字").max(100_000),
});

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const rt = getEchoRuntime();
    const sources = rt.extractor.listSources(id);
    return apiOk({ sources });
  } catch (err) {
    return apiError(err, 500);
  }
}

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = CorpusSchema.parse(await req.json());
    const rt = getEchoRuntime();
    const persona = rt.pipeline.personas.getPersona(id);
    if (!persona) return apiError(new Error("人格档案不存在"), 404);
    const source = await rt.extractor.importAndExtract({
      personaId: id,
      title: body.title,
      sourceType: body.sourceType,
      rawText: body.rawText,
    });
    return apiOk({ source }, 201);
  } catch (err) {
    return apiError(err);
  }
}
