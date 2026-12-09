import { getEchoRuntime } from "@/core/context";
import type { DraftStatus } from "@/db/types";
import { apiError, apiOk } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const personaId = url.searchParams.get("personaId") ?? undefined;
    const status = (url.searchParams.get("status") as DraftStatus | null) ?? undefined;
    const rt = getEchoRuntime();
    const drafts = rt.pipeline.listDrafts({ personaId, status });
    return apiOk({ drafts });
  } catch (err) {
    return apiError(err, 500);
  }
}
