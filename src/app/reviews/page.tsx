"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Edit3, RotateCcw, ShieldAlert, XCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiFetch, type ContentDraftRecord } from "@/lib/echo-client";
import { useEchoShellState } from "@/lib/useEchoShellState";

const STATUS_TABS = [
  { key: "pending_review", label: "待审核" },
  { key: "published", label: "已发布" },
  { key: "blocked", label: "护栏拦截" },
  { key: "publish_failed", label: "发布失败" },
  { key: "rejected", label: "已拒绝" },
  { key: "", label: "全部" },
];

export default function ReviewsPage() {
  const shell = useEchoShellState();
  const [statusFilter, setStatusFilter] = useState("pending_review");
  const [drafts, setDrafts] = useState<ContentDraftRecord[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const loadDrafts = useCallback(async () => {
    if (!shell.selectedPersonaId) {
      setDrafts([]);
      return;
    }
    const qs = new URLSearchParams({ personaId: shell.selectedPersonaId });
    if (statusFilter) qs.set("status", statusFilter);
    const res = await apiFetch<{ drafts: ContentDraftRecord[] }>(`/api/drafts?${qs.toString()}`);
    setDrafts(res.drafts);
  }, [shell.selectedPersonaId, statusFilter]);

  useEffect(() => {
    void loadDrafts();
  }, [loadDrafts]);

  const decide = async (
    draftId: string,
    action: "approve" | "edit_approve" | "reject" | "retry",
    editedText?: string,
  ) => {
    setBusyId(draftId);
    setMsg(null);
    try {
      const res = await apiFetch<{ draft: ContentDraftRecord }>(`/api/drafts/${draftId}/decision`, {
        method: "POST",
        body: JSON.stringify({ action, editedText }),
      });
      setEditingId(null);
      setMsg(
        res.draft.status === "published"
          ? action === "edit_approve"
            ? "润色稿已发布，并已记录风格校准样本供后续生成参考。"
            : "已批准并发布到对应平台通道。"
          : res.draft.status === "blocked"
            ? `修改后文本仍被护栏拦截：${res.draft.guardrailReason}`
            : `已更新状态：${res.draft.status}`,
      );
      await loadDrafts();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell
      personas={shell.personas}
      selectedPersonaId={shell.selectedPersonaId}
      onSelectPersona={shell.selectPersona}
      health={shell.health}
      onSeedDemo={shell.seedDemo}
      seeding={shell.seeding}
    >
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">待审草稿箱与审核日志</h1>
            <p className="text-xs text-[#6f685f]">
              每次修改并批准发布的文案都会沉淀为风格校准样本，让后续表达越来越贴近本人神韵。
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {STATUS_TABS.map((t) => (
              <button
                key={t.key || "all"}
                type="button"
                onClick={() => setStatusFilter(t.key)}
                className={`px-3 py-1.5 rounded-lg text-xs cursor-pointer ${
                  statusFilter === t.key
                    ? "bg-[#a65d37] text-white font-medium"
                    : "bg-[#fffdf9] border border-[#e5ddd0] text-[#6f685f]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {msg && (
          <div className="rounded-xl border border-[#e5ddd0] bg-[#fffdf9] px-4 py-2.5 text-sm">{msg}</div>
        )}

        {drafts.length === 0 ? (
          <div className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] py-14 text-center text-sm text-[#6f685f]">
            当前筛选状态下没有草稿记录。
          </div>
        ) : (
          <div className="space-y-4">
            {drafts.map((d) => {
              const isEditing = editingId === d.id;
              return (
                <article
                  key={d.id}
                  className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6f685f]">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-[#f3ede3] text-[#2c2a27] font-medium">
                        {d.kind === "reply" ? "亲友评论回复" : "主动时间线动态"}
                      </span>
                      <span>触发源：{d.triggerType}</span>
                      <span>·</span>
                      <span>{new Date(d.createdAt).toLocaleString("zh-CN")}</span>
                      {d.recalledMemoryIds.length > 0 && (
                        <span>· 引用 {d.recalledMemoryIds.length} 条记忆</span>
                      )}
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#faf7f2] border border-[#e5ddd0]">
                      {d.status}
                    </span>
                  </div>

                  {isEditing ? (
                    <div className="space-y-2">
                      <textarea
                        rows={4}
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-xl border border-[#a65d37] bg-[#faf7f2]"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busyId === d.id}
                          onClick={() => void decide(d.id, "edit_approve", editText)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#a65d37] text-white text-xs font-medium cursor-pointer"
                        >
                          保存润色并发布
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1.5 rounded-lg text-xs text-[#6f685f] hover:bg-[#f3ede3] cursor-pointer"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-[#2c2a27] whitespace-pre-wrap leading-relaxed">
                      {d.finalText}
                    </p>
                  )}

                  {d.guardrailReason && (
                    <div className="flex items-center gap-1.5 text-xs text-[#9e4747] bg-[#9e4747]/5 px-3 py-2 rounded-lg">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      {d.guardrailReason}
                    </div>
                  )}
                  {d.errorMessage && (
                    <div className="text-xs text-[#9e4747] bg-[#9e4747]/5 px-3 py-2 rounded-lg">
                      发布失败：{d.errorMessage}
                    </div>
                  )}

                  {!isEditing && d.status === "pending_review" && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => void decide(d.id, "approve")}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#4f6d5a] text-white text-xs font-medium cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        批准发布
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(d.id);
                          setEditText(d.generatedText);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#e5ddd0] bg-[#faf7f2] text-xs cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        润色后发布
                      </button>
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => void decide(d.id, "reject")}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#9e4747]/30 text-[#9e4747] text-xs cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        拒绝
                      </button>
                    </div>
                  )}

                  {d.status === "publish_failed" && (
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => void decide(d.id, "retry")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#a65d37] text-white text-xs cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      重试发布
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
