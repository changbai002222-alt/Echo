import { z } from "zod";
import { getEchoRuntime } from "@/core/context";
import { apiError, apiOk } from "../../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreateRuleSchema = z.object({
  ruleType: z.enum(["forbidden_keyword", "forbidden_topic"]),
  pattern: z.string().min(1, "规则内容不能为空").max(200),
});

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const rt = getEchoRuntime();
    const rules = rt.pipeline.guardrails.listRules(id);
    return apiOk({ rules });
  } catch (err) {
    return apiError(err, 500);
  }
}

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = CreateRuleSchema.parse(await req.json());
    const rt = getEchoRuntime();
    const persona = rt.pipeline.personas.getPersona(id);
    if (!persona) return apiError(new Error("人格档案不存在"), 404);
    const rule = rt.pipeline.guardrails.addCustomRule(id, body);
    return apiOk({ rule }, 201);
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const ruleId = url.searchParams.get("ruleId");
    if (!ruleId) return apiError(new Error("缺少 ruleId 参数"), 400);
    const rt = getEchoRuntime();
    const res = rt.pipeline.guardrails.deleteCustomRule(id, ruleId);
    if (!res.deleted) {
      return apiError(new Error(res.refusal || "无法删除规则"), 403);
    }
    return apiOk({ deleted: true });
  } catch (err) {
    return apiError(err);
  }
}
