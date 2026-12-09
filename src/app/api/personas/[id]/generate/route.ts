import { z } from "zod";
import { getEchoRuntime } from "@/core/context";
import { apiError, apiOk } from "../../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GenerateSchema = z.object({
  topicHint: z.string().max(200).optional(),
  platformAccountId: z.string().optional(),
  overrideText: z.string().max(2000).optional(),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const raw = await req.json().catch(() => ({}));
    const body = GenerateSchema.parse(raw);
    const rt = getEchoRuntime();
    const draft = await rt.pipeline.generateDraft({
      personaId: id,
      platformAccountId: body.platformAccountId,
      kind: "post",
      triggerType: "manual",
      topicHint: body.topicHint,
      overrideText: body.overrideText,
    });
    return apiOk({ draft }, 201);
  } catch (err) {
    return apiError(err);
  }
}
