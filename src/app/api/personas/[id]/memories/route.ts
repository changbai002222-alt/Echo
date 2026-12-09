import { z } from "zod";
import { getEchoRuntime } from "@/core/context";
import { apiError, apiOk } from "../../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AddMemoriesSchema = z.object({
  sourceId: z.string().optional().nullable(),
  items: z
    .array(
      z.object({
        content: z.string().min(1).max(1000),
        tags: z.array(z.string()).optional(),
        eventDate: z.string().optional().nullable(),
        importance: z.number().int().min(1).max(5).optional(),
        isConfirmed: z.boolean().optional(),
      }),
    )
    .min(1),
  mergeStyle: z
    .object({
      catchphrases: z.array(z.string()).optional(),
      sampleUtterances: z.array(z.string()).optional(),
      favoriteTopics: z.array(z.string()).optional(),
    })
    .optional(),
});

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const query = url.searchParams.get("q") ?? undefined;
    const includeUnconfirmed = url.searchParams.get("includeUnconfirmed") === "1";
    const rt = getEchoRuntime();
    const memories = rt.pipeline.memories.listMemories(id, { query, includeUnconfirmed });
    return apiOk({ memories });
  } catch (err) {
    return apiError(err, 500);
  }
}

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = AddMemoriesSchema.parse(await req.json());
    const rt = getEchoRuntime();
    const persona = rt.pipeline.personas.getPersona(id);
    if (!persona) return apiError(new Error("人格档案不存在"), 404);

    const memories = rt.pipeline.memories.addMemories(
      id,
      body.items.map((item) => ({
        ...item,
        sourceId: body.sourceId ?? null,
        isConfirmed: item.isConfirmed !== false,
      })),
    );

    if (body.sourceId) {
      rt.extractor.markConfirmed(body.sourceId);
    }

    if (body.mergeStyle && persona.lifecycleStatus !== "sealed") {
      const nextCatch = Array.from(
        new Set([...persona.style.catchphrases, ...(body.mergeStyle.catchphrases ?? [])]),
      ).slice(0, 12);
      const nextSamples = Array.from(
        new Set([...persona.style.sampleUtterances, ...(body.mergeStyle.sampleUtterances ?? [])]),
      ).slice(0, 10);
      const nextTopics = Array.from(
        new Set([...persona.traits.favoriteTopics, ...(body.mergeStyle.favoriteTopics ?? [])]),
      ).slice(0, 12);

      rt.pipeline.personas.updatePersona(id, {
        style: { catchphrases: nextCatch, sampleUtterances: nextSamples },
        traits: { favoriteTopics: nextTopics },
      });
    }

    return apiOk({ memories }, 201);
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const memoryId = url.searchParams.get("memoryId");
    if (!memoryId) return apiError(new Error("缺少 memoryId 参数"), 400);
    const rt = getEchoRuntime();
    const deleted = rt.pipeline.memories.deleteMemory(id, memoryId);
    return apiOk({ deleted });
  } catch (err) {
    return apiError(err);
  }
}
