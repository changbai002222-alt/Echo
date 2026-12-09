import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function apiOk<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function apiError(err: unknown, fallbackStatus = 400) {
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: "参数校验失败", details: err.issues },
      { status: 400 },
    );
  }
  const message = err instanceof Error ? err.message : String(err);
  const status = message.includes("不存在")
    ? 404
    : message.includes("封存") || message.includes("不可")
      ? 409
      : fallbackStatus;
  return NextResponse.json({ error: message }, { status });
}
