import { z } from "zod";
import { getEchoRuntime } from "@/core/context";
import { apiError, apiOk } from "../../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DecisionSchema = z.object({
  action: z.enum(["approve", "edit_approve", "reject", "retry"]),
  editedText: z.string().max(2000).optional(),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = DecisionSchema.parse(await req.json());
    const rt = getEchoRuntime();
    const draft = await rt.pipeline.decideDraft({
      draftId: id,
      action: body.action,
      editedText: body.editedText,
    });
    return apiOk({ draft });
  } catch (err) {
    return apiError(err);
  }
}
