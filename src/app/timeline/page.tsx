"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, MessageCircle, Plug, Send } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  apiFetch,
  type PlatformAccountRecord,
  type SandboxTimelineRecord,
} from "@/lib/echo-client";
import { useEchoShellState } from "@/lib/useEchoShellState";

interface EnrichedAccount extends PlatformAccountRecord {
  displayName: string;
  health: { ok: boolean; detail?: string };
}

export default function TimelinePage() {
  const shell = useEchoShellState();
  const [timeline, setTimeline] = useState<SandboxTimelineRecord[]>([]);
  const [platformAccountId, setPlatformAccountId] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<EnrichedAccount[]>([]);
  const [visitorName, setVisitorName] = useState("女儿 · 小安");
  const [commentBodyMap, setCommentBodyMap] = useState<Record<string, string>>({});
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!shell.selectedPersonaId) {
      setTimeline([]);
      setAccounts([]);
      return;
    }
    const [tRes, aRes] = await Promise.all([
      apiFetch<{ platformAccountId: string | null; items: SandboxTimelineRecord[] }>(
        `/api/sandbox/timeline?personaId=${encodeURIComponent(shell.selectedPersonaId)}`,
      ),
      apiFetch<{ accounts: EnrichedAccount[] }>(
        `/api/adapters?personaId=${encodeURIComponent(shell.selectedPersonaId)}`,
      ),
    ]);
    setPlatformAccountId(tRes.platformAccountId);
    setTimeline(tRes.items);
    setAccounts(aRes.accounts);
  }, [shell.selectedPersonaId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const grouped = useMemo(() => {
    const posts = timeline.filter((i) => !i.parentId);
    const repliesByPost = new Map<string, SandboxTimelineRecord[]>();
    for (const item of timeline) {
      if (item.parentId) {
        const arr = repliesByPost.get(item.parentId) ?? [];
        arr.push(item);
        repliesByPost.set(item.parentId, arr);
      }
    }
    for (const arr of repliesByPost.values()) {
      arr.sort((a, b) => a.createdAt - b.createdAt);
    }
    return posts.map((post) => ({
      post,
      comments: repliesByPost.get(post.id) ?? [],
    }));
  }, [timeline]);

  const handleComment = async (postId: string) => {
    const body = (commentBodyMap[postId] ?? "").trim();
    if (!platformAccountId || !body) return;
    setBusyPostId(postId);
    setMsg(null);
    try {
      const res = await apiFetch<{
        tickResult: { repliesCreated: number } | null;
      }>("/api/sandbox/timeline", {
        method: "POST",
        body: JSON.stringify({
          platformAccountId,
          parentId: postId,
          authorName: visitorName.trim() || "亲友",
          body,
          autoTick: true,
        }),
      });
      setCommentBodyMap((prev) => ({ ...prev, [postId]: "" }));
      const mode = shell.currentPersona?.defaultPublishMode;
      setMsg(
        mode === "auto"
          ? "亲友留言已发布，并已由回响自动生成回复！"
          : `亲友留言已发送，系统已生成 ${res.tickResult?.repliesCreated ?? 0} 条回响回复草稿，请前往「待审草稿箱」确认后发出。`,
      );
      await loadAll();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyPostId(null);
    }
  };

  const handleUpdateAccount = async (
    accountId: string,
    patch: { publishModeOverride?: "inherit" | "review" | "auto"; enabled?: boolean },
  ) => {
    try {
      await apiFetch("/api/adapters", {
        method: "PATCH",
        body: JSON.stringify({ accountId, ...patch }),
      });
      await loadAll();
      setMsg("平台通道配置已更新。");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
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
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-semibold">回响社交时间线与多平台适配器</h1>
          <p className="text-xs text-[#6f685f]">
            在本地沙盒时间线模拟亲友留言互动，并统一管理外部社交平台适配器插件与独立发布模式。
          </p>
        </div>

        {msg && (
          <div className="rounded-xl border border-[#e5ddd0] bg-[#fffdf9] px-4 py-2.5 text-sm flex items-center justify-between">
            <span>{msg}</span>
            <Link href="/reviews" className="text-xs text-[#a65d37] hover:underline shrink-0 ml-3">
              去草稿箱查看 →
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Sandbox Timeline */}
          <section className="lg:col-span-2 space-y-4">
            <div className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-medium flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-[#a65d37]" />
                本地沙盒社交时间线
              </div>
              <label className="flex items-center gap-2 text-xs">
                <span className="text-[#6f685f]">模拟留言身份：</span>
                <input
                  value={visitorName}
                  onChange={(e) => setVisitorName(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-[#e5ddd0] bg-[#faf7f2] w-36"
                />
              </label>
            </div>

            {grouped.length === 0 ? (
              <div className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] py-14 text-center text-sm text-[#6f685f]">
                时间线暂无动态。去「总览台」起草并批准一条动态，或加载示例档案试试吧。
              </div>
            ) : (
              grouped.map(({ post, comments }) => (
                <article
                  key={post.id}
                  className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-5 space-y-4"
                >
                  <div className="flex items-center justify-between text-xs text-[#6f685f]">
                    <span className="font-medium text-sm text-[#2c2a27]">{post.authorName}</span>
                    <span>{new Date(post.createdAt).toLocaleString("zh-CN")}</span>
                  </div>
                  <p className="text-sm text-[#2c2a27] whitespace-pre-wrap leading-relaxed">
                    {post.body}
                  </p>

                  {comments.length > 0 && (
                    <div className="space-y-2 pl-4 border-l-2 border-[#e5ddd0]">
                      {comments.map((c) => (
                        <div key={c.id} className="text-xs space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-medium ${
                                c.authorRole === "echo" ? "text-[#a65d37]" : "text-[#2c2a27]"
                              }`}
                            >
                              {c.authorName}
                            </span>
                            <span className="text-[#6f685f]">
                              {new Date(c.createdAt).toLocaleTimeString("zh-CN")}
                            </span>
                          </div>
                          <p className="text-[#2c2a27] whitespace-pre-wrap">{c.body}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {shell.currentPersona?.lifecycleStatus !== "sealed" && (
                    <div className="flex gap-2 pt-1">
                      <input
                        value={commentBodyMap[post.id] ?? ""}
                        onChange={(e) =>
                          setCommentBodyMap((prev) => ({ ...prev, [post.id]: e.target.value }))
                        }
                        placeholder={`以「${visitorName || "亲友"}」的身份给这条动态留言...`}
                        className="flex-1 px-3 py-1.5 text-xs rounded-xl border border-[#e5ddd0] bg-[#faf7f2]"
                      />
                      <button
                        type="button"
                        disabled={busyPostId === post.id || !(commentBodyMap[post.id] ?? "").trim()}
                        onClick={() => void handleComment(post.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#a65d37] text-white text-xs disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        留言
                      </button>
                    </div>
                  )}
                </article>
              ))
            )}
          </section>

          {/* Platform Adapters Panel */}
          <section className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-5 space-y-4">
            <div className="flex items-center gap-2 font-medium text-[#2c2a27]">
              <Plug className="w-4 h-4 text-[#a65d37]" />
              已接入平台适配器
            </div>

            {accounts.length === 0 ? (
              <div className="text-xs text-[#6f685f]">暂无平台通道</div>
            ) : (
              <div className="space-y-3">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="rounded-xl border border-[#e5ddd0] bg-[#faf7f2] p-3.5 space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-medium text-sm text-[#2c2a27]">{acc.accountLabel}</div>
                        <div className="text-[#6f685f]">
                          协议：{acc.displayName} ({acc.adapterId})
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${
                          acc.health.ok
                            ? "bg-[#4f6d5a]/15 text-[#4f6d5a]"
                            : "bg-[#9e4747]/15 text-[#9e4747]"
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {acc.health.ok ? "健康" : "异常"}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[#6f685f]">通道发布模式：</span>
                      <select
                        value={acc.publishModeOverride}
                        disabled={shell.currentPersona?.lifecycleStatus === "sealed"}
                        onChange={(e) =>
                          void handleUpdateAccount(acc.id, {
                            publishModeOverride: e.target.value as "inherit" | "review" | "auto",
                          })
                        }
                        className="px-2 py-1 rounded border border-[#e5ddd0] bg-white"
                      >
                        <option value="inherit">继承人格默认</option>
                        <option value="review">强制草稿审核</option>
                        <option value="auto">通道自动托管</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[#6f685f]">通道启用状态：</span>
                      <button
                        type="button"
                        disabled={shell.currentPersona?.lifecycleStatus === "sealed"}
                        onClick={() => void handleUpdateAccount(acc.id, { enabled: !acc.enabled })}
                        className={`px-2.5 py-0.5 rounded cursor-pointer ${
                          acc.enabled
                            ? "bg-[#4f6d5a] text-white"
                            : "bg-[#e5ddd0] text-[#6f685f]"
                        }`}
                      >
                        {acc.enabled ? "已开启" : "已停用"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-dashed border-[#e5ddd0] p-3 text-xs text-[#6f685f] space-y-1">
              <div className="font-medium text-[#2c2a27]">插件扩展位</div>
              <p>
                所有社交平台均遵循{" "}
                <code className="px-1 bg-[#f3ede3] rounded">src/adapters/types.ts</code>{" "}
                契约，后续可按需接入 Bluesky、X、Telegram 或基于{" "}
                <code className="px-1 bg-[#f3ede3] rounded">cua-driver</code> 的浏览器适配器。
              </p>
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
