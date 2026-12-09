import { z } from "zod";
import { getEchoRuntime } from "@/core/context";
import { apiError, apiOk } from "../../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LifecycleSchema = z.object({
  status: z.enum(["active", "paused", "sealed"]),
  confirmSeal: z.boolean().optional(),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = LifecycleSchema.parse(await req.json());
    const rt = getEchoRuntime();
    const result = rt.pipeline.transitionLifecycle(id, body.status, body.confirmSeal);
    return apiOk(result);
  } catch (err) {
    return apiError(err);
  }
}
