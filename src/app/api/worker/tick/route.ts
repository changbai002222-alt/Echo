import { z } from "zod";
import { getEchoRuntime } from "@/core/context";
import { apiError, apiOk } from "../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TickSchema = z.object({
  personaId: z.string().optional(),
  forcePost: z.boolean().optional(),
});

export async function POST(req: Request) {
  try {
    const raw = await req.json().catch(() => ({}));
    const body = TickSchema.parse(raw);
    const rt = getEchoRuntime();
    const result = await rt.pipeline.runTick({
      personaId: body.personaId,
      forcePost: body.forcePost,
    });
    return apiOk(result);
  } catch (err) {
    return apiError(err, 500);
  }
}
