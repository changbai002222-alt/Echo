import { z } from "zod";
import { getEchoRuntime } from "@/core/context";
import { apiError, apiOk } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PatchAccountSchema = z.object({
  accountId: z.string().min(1),
  publishModeOverride: z.enum(["inherit", "review", "auto"]).optional(),
  enabled: z.boolean().optional(),
});

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const personaId = url.searchParams.get("personaId") ?? undefined;
    const rt = getEchoRuntime();
    const registered = rt.adapters.list().map((a) => ({
      id: a.id,
      displayName: a.displayName,
      capabilities: a.capabilities,
    }));
    const accounts = rt.pipeline.personas.listPlatformAccounts(personaId);
    const enriched = await Promise.all(
      accounts.map(async (acc) => {
        const adapter = rt.adapters.get(acc.adapterId);
        const health = await adapter.healthCheck({
          id: acc.id,
          personaId: acc.personaId,
          adapterId: acc.adapterId,
          accountLabel: acc.accountLabel,
          config: acc.config,
          credentialsRef: acc.credentialsRef,
          lastCursor: acc.lastCursor,
        });
        return { ...acc, displayName: adapter.displayName, health };
      }),
    );
    return apiOk({ registered, accounts: enriched });
  } catch (err) {
    return apiError(err, 500);
  }
}

export async function PATCH(req: Request) {
  try {
    const body = PatchAccountSchema.parse(await req.json());
    const rt = getEchoRuntime();
    const account = rt.pipeline.personas.updatePlatformAccount(body.accountId, {
      publishModeOverride: body.publishModeOverride,
      enabled: body.enabled,
    });
    return apiOk({ account });
  } catch (err) {
    return apiError(err);
  }
}
