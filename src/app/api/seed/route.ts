import { getEchoRuntime } from "@/core/context";
import { ensureDemoPersonaSeed } from "@/core/seed";
import { apiError, apiOk } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const rt = getEchoRuntime();
    const res = await ensureDemoPersonaSeed(rt);
    return apiOk(res, res.seeded ? 201 : 200);
  } catch (err) {
    return apiError(err, 500);
  }
}
