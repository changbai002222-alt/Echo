"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Archive,
  Clock,
  PauseCircle,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiFetch, type ContentDraftRecord, type MemoryRecord } from "@/lib/echo-client";
import { useEchoShellState } from "@/lib/useEchoShellState";

export default function DashboardPage() {
  const shell = useEchoShellState();
  const [drafts, setDrafts] = useState<ContentDraftRecord[]>([]);
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [topicHint, setTopicHint] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [sealDialogOpen, setSealDialogOpen] = useState(false);
  const [sealConfirmText, setSealConfirmText] = useState("");

  const loadDetails = useCallback(async () => {
    if (!shell.selectedPersonaId) {
      setDrafts([]);
      setMemories([]);
      return;
    }
    const [d, m] = await Promise.all([
      apiFetch<{ drafts: ContentDraftRecord[] }>(
        `/api/drafts?personaId=${encodeURIComponent(shell.selectedPersonaId)}`,
      ),
      apiFetch<{ memories: MemoryRecord[] }>(
        `/api/personas/${encodeURIComponent(shell.selectedPersonaId)}/memories`,
      ),
    ]);
    setDrafts(d.drafts);
    setMemories(m.memories);
  }, [shell.selectedPersonaId]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  const handleGenerate = async () => {
    if (!shell.currentPersona) return;
    setBusy("generate");
    setFeedback(null);
    try {
      const res = await apiFetch<{ draft: ContentDraftRecord }>(
        `/api/personas/${shell.currentPersona.id}/generate`,
        {
          method: "POST",
          body: JSON.stringify({ topicHint: topicHint.trim() || undefined }),
        },
      );
      setTopicHint("");
      setFeedback(
        res.draft.status === "published"
          ? "已生成并自动发布到沙盒时间线。"
          : res.draft.status === "blocked"
            ? `已被安全护栏拦截：${res.draft.guardrailReason}`
            : "已生成动态草稿并送入待审草稿箱。",
      );
      await loadDetails();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleTick = async () => {
    if (!shell.currentPersona) return;
    setBusy("tick");
    setFeedback(null);
    try {
      const res = await apiFetch<{ draftsCreated: number; repliesCreated: number }>(
        "/api/worker/tick",
        {
          method: "POST",
          body: JSON.stringify({ personaId: shell.currentPersona.id, forcePost: true }),
        },
      );
      setFeedback(
        `已完成一次节律推进：新起草动态 ${res.draftsCreated} 条，回应亲友评论 ${res.repliesCreated} 条。`,
      );
      await loadDetails();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleLifecycle = async (status: "active" | "paused" | "sealed", confirmSeal?: boolean) => {
    if (!shell.currentPersona) return;
    setBusy("lifecycle");
    setFeedback(null);
    try {
      const res = await apiFetch<{
        lifecycleStatus: string;
        rejectedDraftCount: number;
      }>(`/api/personas/${shell.currentPersona.id}/lifecycle`, {
        method: "POST",
        body: JSON.stringify({ status, confirmSeal }),
      });
      setSealDialogOpen(false);
      setSealConfirmText("");
      setFeedback(
        status === "sealed"
          ? `已完成永久封存，同时驳回未发布草稿 ${res.rejectedDraftCount} 条。`
          : status === "paused"
            ? "已暂停自动节律与发布，草稿箱记录保留。"
            : "已恢复活跃状态。",
      );
      await Promise.all([shell.refreshShell(), loadDetails()]);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const persona = shell.currentPersona;
  const pendingCount = drafts.filter((d) => d.status === "pending_review").length;
  const publishedCount = drafts.filter((d) => d.status === "published").length;
  const blockedCount = drafts.filter((d) => d.status === "blocked").length;

  return (
    <AppShell
      personas={shell.personas}
      selectedPersonaId={shell.selectedPersonaId}
      onSelectPersona={shell.selectPersona}
      health={shell.health}
      onSeedDemo={shell.seedDemo}
      seeding={shell.seeding}
    >
      {shell.loading ? (
        <div className="py-16 text-center text-sm text-[#6f685f]">正在唤醒回响记忆库...</div>
      ) : !persona ? (
        <div className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-10 text-center space-y-5">
          <div className="w-12 h-12 rounded-full bg-[#a65d37]/12 text-[#a65d37] flex items-center justify-center mx-auto text-lg font-semibold">
            回
          </div>
          <div className="space-y-2 max-w-lg mx-auto">
            <h1 className="text-xl font-semibold text-[#2c2a27]">欢迎来到 Echo（回响）</h1>
            <p className="text-sm text-[#6f685f]">
              把亲人的性格、作息与生活片段温润地保存下来，在多重护栏与家属审核下延续温和而克制的社交回响。
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={shell.seedDemo}
              disabled={shell.seeding}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#a65d37] text-white text-sm font-medium hover:bg-[#8d4d2c] cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {shell.seeding ? "正在加载..." : "一键体验示例档案（父亲 · 林山）"}
            </button>
            <Link
              href="/studio"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#e5ddd0] bg-[#faf7f2] text-sm text-[#2c2a27] hover:bg-[#f3ede3]"
            >
              自己从头录入一份人格档案
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {feedback && (
            <div className="rounded-xl border border-[#e5ddd0] bg-[#fffdf9] px-4 py-3 text-sm text-[#2c2a27]">
              {feedback}
            </div>
          )}

          {/* Top Persona Summary & Kill Switch */}
          <section className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="text-2xl font-semibold text-[#2c2a27]">
                    {persona.name}
                    <span className="ml-2 text-sm font-normal text-[#6f685f]">
                      · {persona.relationLabel}
                    </span>
                  </h1>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      persona.lifecycleStatus === "active"
                        ? "bg-[#4f6d5a]/15 text-[#4f6d5a]"
                        : persona.lifecycleStatus === "paused"
                          ? "bg-[#a65d37]/15 text-[#a65d37]"
                          : "bg-[#9e4747]/15 text-[#9e4747]"
                    }`}
                  >
                    {persona.lifecycleStatus === "active"
                      ? "活跃运行中"
                      : persona.lifecycleStatus === "paused"
                        ? "已静默暂停"
                        : "已永久封存（只读纪念态）"}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs bg-[#f3ede3] text-[#6f685f]">
                    默认模式：{persona.defaultPublishMode === "review" ? "草稿审核制" : "自动托管"}
                  </span>
                </div>
                <p className="text-sm text-[#6f685f] max-w-3xl">{persona.bio}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {persona.traits.personalityKeywords.map((kw) => (
                    <span
                      key={kw}
                      className="text-xs px-2.5 py-1 rounded-md bg-[#faf7f2] border border-[#e5ddd0] text-[#6f685f]"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {persona.lifecycleStatus === "active" && (
                  <button
                    type="button"
                    disabled={busy === "lifecycle"}
                    onClick={() => void handleLifecycle("paused")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#e5ddd0] bg-[#faf7f2] text-sm text-[#2c2a27] hover:bg-[#f3ede3] cursor-pointer"
                  >
                    <PauseCircle className="w-4 h-4 text-[#a65d37]" />
                    一键暂停
                  </button>
                )}
                {persona.lifecycleStatus === "paused" && (
                  <button
                    type="button"
                    disabled={busy === "lifecycle"}
                    onClick={() => void handleLifecycle("active")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#4f6d5a]/30 bg-[#4f6d5a]/10 text-sm text-[#4f6d5a] hover:bg-[#4f6d5a]/20 cursor-pointer"
                  >
                    <PlayCircle className="w-4 h-4" />
                    恢复活跃
                  </button>
                )}
                {persona.lifecycleStatus !== "sealed" && (
                  <button
                    type="button"
                    onClick={() => setSealDialogOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#9e4747]/30 bg-[#9e4747]/10 text-sm text-[#9e4747] hover:bg-[#9e4747]/20 cursor-pointer"
                  >
                    <Archive className="w-4 h-4" />
                    永久封存
                  </button>
                )}
              </div>
            </div>

            {sealDialogOpen && (
              <div className="rounded-xl border border-[#9e4747]/40 bg-[#9e4747]/5 p-4 space-y-3">
                <div className="flex items-start gap-2 text-sm text-[#9e4747]">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  <div>
                    <strong>永久封存确认（不可逆）：</strong>
                    封存后将自动驳回全部待审草稿、停用所有平台发布通道并锁死档案，仅保留历史时间线与记忆供亲友缅怀。请输入{" "}
                    <code className="px-1 bg-white rounded">封存</code> 后确认。
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={sealConfirmText}
                    onChange={(e) => setSealConfirmText(e.target.value)}
                    placeholder="请输入：封存"
                    className="px-3 py-1.5 text-sm rounded-lg border border-[#e5ddd0] bg-white"
                  />
                  <button
                    type="button"
                    disabled={sealConfirmText.trim() !== "封存" || busy === "lifecycle"}
                    onClick={() => void handleLifecycle("sealed", true)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#9e4747] text-white text-sm disabled:opacity-40 cursor-pointer"
                  >
                    确认永久封存
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSealDialogOpen(false);
                      setSealConfirmText("");
                    }}
                    className="px-3 py-1.5 rounded-lg text-sm text-[#6f685f] hover:bg-[#f3ede3] cursor-pointer"
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Metrics Grid */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-4">
              <div className="text-xs text-[#6f685f]">已确认长期记忆</div>
              <div className="mt-1 text-2xl font-semibold">{memories.length} 条</div>
              <Link href="/studio" className="mt-2 inline-block text-xs text-[#a65d37] hover:underline">
                管理人格与语料 →
              </Link>
            </div>
            <div className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-4">
              <div className="text-xs text-[#6f685f]">待监护人审核草稿</div>
              <div className="mt-1 text-2xl font-semibold text-[#a65d37]">{pendingCount} 条</div>
              <Link href="/reviews" className="mt-2 inline-block text-xs text-[#a65d37] hover:underline">
                前往审核润色 →
              </Link>
            </div>
            <div className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-4">
              <div className="text-xs text-[#6f685f]">已发出回响动态</div>
              <div className="mt-1 text-2xl font-semibold text-[#4f6d5a]">{publishedCount} 条</div>
              <Link href="/timeline" className="mt-2 inline-block text-xs text-[#a65d37] hover:underline">
                查看沙盒时间线 →
              </Link>
            </div>
            <div className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-4">
              <div className="text-xs text-[#6f685f]">安全护栏拦截记录</div>
              <div className="mt-1 text-2xl font-semibold">{blockedCount} 次</div>
              <div className="mt-2 inline-flex items-center gap-1 text-xs text-[#6f685f]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#4f6d5a]" />
                系统底线常驻保护
              </div>
            </div>
          </section>

          {/* Quick Actions & Recent Activity */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-5 space-y-4">
              <div className="flex items-center gap-2 font-medium text-[#2c2a27]">
                <Zap className="w-4 h-4 text-[#a65d37]" />
                即时触发与生活节律调试
              </div>
              <p className="text-xs text-[#6f685f]">
                活跃时段：
                {persona.rhythm.activeWindows.map((w) => `${w.start}-${w.end}`).join("、")}
                （每周上限 {persona.rhythm.maxPostsPerWeek} 条，冷却 {persona.rhythm.minCooldownMinutes} 分钟）
              </p>
              <input
                type="text"
                value={topicHint}
                onChange={(e) => setTopicHint(e.target.value)}
                disabled={persona.lifecycleStatus === "sealed"}
                placeholder="可选触发主题（如：秋天的桂花茶）"
                className="w-full px-3 py-2 text-sm rounded-xl border border-[#e5ddd0] bg-[#faf7f2] focus:outline-none focus:border-[#a65d37]"
              />
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={busy !== null || persona.lifecycleStatus === "sealed"}
                  onClick={() => void handleGenerate()}
                  className="w-full py-2 px-4 rounded-xl bg-[#a65d37] text-white text-sm font-medium hover:bg-[#8d4d2c] disabled:opacity-50 cursor-pointer"
                >
                  {busy === "generate" ? "正在起草..." : "立即按人格起草一条动态"}
                </button>
                <button
                  type="button"
                  disabled={busy !== null || persona.lifecycleStatus !== "active"}
                  onClick={() => void handleTick()}
                  className="w-full py-2 px-4 rounded-xl border border-[#e5ddd0] bg-[#faf7f2] text-sm text-[#2c2a27] hover:bg-[#f3ede3] disabled:opacity-50 cursor-pointer"
                >
                  <Clock className="w-4 h-4 inline mr-1.5" />
                  {busy === "tick" ? "正在推进..." : "推进一次完整节律与评论检查"}
                </button>
              </div>
            </div>

            <div className="lg:col-span-2 rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-medium text-[#2c2a27]">最近动态与护栏审计</h2>
                <Link href="/reviews" className="text-xs text-[#a65d37] hover:underline">
                  查看全部 →
                </Link>
              </div>
              {drafts.length === 0 ? (
                <div className="py-8 text-center text-sm text-[#6f685f]">
                  还没有生成记录，点击左侧按钮即可试写第一条回响动态。
                </div>
              ) : (
                <div className="divide-y divide-[#e5ddd0]">
                  {drafts.slice(0, 5).map((d) => (
                    <div key={d.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs text-[#6f685f]">
                          <span>{d.kind === "reply" ? "评论回复" : "主动动态"}</span>
                          <span>·</span>
                          <span>{new Date(d.createdAt).toLocaleString("zh-CN")}</span>
                          {d.recalledMemoryIds.length > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-[#f3ede3]">
                              召回 {d.recalledMemoryIds.length} 条记忆
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-[#2c2a27] line-clamp-2">{d.finalText}</p>
                        {d.guardrailReason && (
                          <p className="text-xs text-[#9e4747]">护栏提示：{d.guardrailReason}</p>
                        )}
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-xs ${
                          d.status === "published"
                            ? "bg-[#4f6d5a]/15 text-[#4f6d5a]"
                            : d.status === "pending_review"
                              ? "bg-[#a65d37]/15 text-[#a65d37]"
                              : d.status === "blocked" || d.status === "publish_failed"
                                ? "bg-[#9e4747]/15 text-[#9e4747]"
                                : "bg-[#f3ede3] text-[#6f685f]"
                        }`}
                      >
                        {d.status === "published"
                          ? "已发布"
                          : d.status === "pending_review"
                            ? "待审核"
                            : d.status === "blocked"
                              ? "已拦截"
                              : d.status === "rejected"
                                ? "已拒绝"
                                : d.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
