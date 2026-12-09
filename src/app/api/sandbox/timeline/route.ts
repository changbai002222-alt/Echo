import { z } from "zod";
import type { SandboxAdapter } from "@/adapters/sandbox";
import { getEchoRuntime } from "@/core/context";
import { apiError, apiOk } from "../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CommentSchema = z.object({
  platformAccountId: z.string().min(1),
  parentId: z.string().min(1),
  authorName: z.string().min(1).max(40),
  body: z.string().min(1).max(500),
  autoTick: z.boolean().optional(),
});

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const platformAccountId = url.searchParams.get("platformAccountId");
    const personaId = url.searchParams.get("personaId");
    const rt = getEchoRuntime();
    const sandbox = rt.adapters.get("sandbox") as SandboxAdapter;

    let targetAccountId = platformAccountId;
    if (!targetAccountId) {
      const accounts = rt.pipeline.personas.listPlatformAccounts(personaId ?? undefined);
      const sb = accounts.find((a) => a.adapterId === "sandbox");
      targetAccountId = sb?.id ?? null;
    }

    if (!targetAccountId) {
      return apiOk({ platformAccountId: null, items: [] });
    }
    const items = sandbox.listTimeline(targetAccountId);
    return apiOk({ platformAccountId: targetAccountId, items });
  } catch (err) {
    return apiError(err, 500);
  }
}

export async function POST(req: Request) {
  try {
    const body = CommentSchema.parse(await req.json());
    const rt = getEchoRuntime();
    const sandbox = rt.adapters.get("sandbox") as SandboxAdapter;
    const comment = sandbox.addVisitorComment({
      platformAccountId: body.platformAccountId,
      parentId: body.parentId,
      authorName: body.authorName,
      body: body.body,
    });

    let tickResult = null;
    if (body.autoTick !== false) {
      const account = rt.pipeline.personas.getPlatformAccount(body.platformAccountId);
      if (account) {
        tickResult = await rt.pipeline.runTick({ personaId: account.personaId });
      }
    }

    return apiOk({ comment, tickResult }, 201);
  } catch (err) {
    return apiError(err);
  }
}
