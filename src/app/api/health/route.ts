import { getEchoRuntime } from "@/core/context";
import { apiError, apiOk } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const rt = getEchoRuntime();
    const personas = rt.pipeline.personas.listPersonas();
    const accounts = rt.pipeline.personas.listPlatformAccounts();
    const lastTick = rt.db.sqlite
      .prepare("SELECT * FROM worker_ticks ORDER BY created_at DESC LIMIT 1")
      .get() as Record<string, unknown> | undefined;

    const adapterStatuses = await Promise.all(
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
        return {
          accountId: acc.id,
          adapterId: acc.adapterId,
          displayName: adapter.displayName,
          ...health,
        };
      }),
    );

    return apiOk({
      ok: true,
      dbPath: rt.db.dbPath,
      llmProvider: rt.llm.kind,
      llmModel: rt.llm.modelName,
      isMockLlm: rt.isMockLlm,
      personaCount: personas.length,
      lastTick: lastTick ?? null,
      adapters: adapterStatuses,
    });
  } catch (err) {
    return apiError(err, 500);
  }
}
