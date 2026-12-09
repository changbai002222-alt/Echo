"use client";

import { useCallback, useEffect, useState } from "react";
import { Lock, Plus, Search, Shield, Sparkles, Trash2, Upload } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  apiFetch,
  type GuardrailRuleRecord,
  type MemoryRecord,
  type PersonaRecord,
} from "@/lib/echo-client";
import type { ExtractedCorpusResult } from "@/db/types";
import { useEchoShellState } from "@/lib/useEchoShellState";

export default function StudioPage() {
  const shell = useEchoShellState();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [creatingNew, setCreatingNew] = useState(false);

  // Form states
  const [name, setName] = useState("");
  const [relationLabel, setRelationLabel] = useState("家人");
  const [bio, setBio] = useState("");
  const [disclosureTemplate, setDisclosureTemplate] = useState("Echo · 数字回响");
  const [keywordsText, setKeywordsText] = useState("温和, 细心");
  const [topicsText, setTopicsText] = useState("茶饮日常, 季节变化");
  const [catchphrasesText, setCatchphrasesText] = useState("慢慢来，别着急");
  const [samplesText, setSamplesText] = useState("");
  const [windowStart, setWindowStart] = useState("08:00");
  const [windowEnd, setWindowEnd] = useState("21:30");
  const [maxPostsPerWeek, setMaxPostsPerWeek] = useState(3);
  const [minCooldownMinutes, setMinCooldownMinutes] = useState(360);
  const [anniversaryDate, setAnniversaryDate] = useState("");
  const [anniversaryLabel, setAnniversaryLabel] = useState("");
  const [defaultPublishMode, setDefaultPublishMode] = useState<"review" | "auto">("review");

  // Rules & memories
  const [rules, setRules] = useState<GuardrailRuleRecord[]>([]);
  const [newRuleType, setNewRuleType] = useState<"forbidden_keyword" | "forbidden_topic">("forbidden_keyword");
  const [newRulePattern, setNewRulePattern] = useState("");
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [memQuery, setMemQuery] = useState("");
  const [manualMemory, setManualMemory] = useState("");

  // Corpus extraction
  const [corpusTitle, setCorpusTitle] = useState("生前聊天与随笔");
  const [corpusType, setCorpusType] = useState<"chat_log" | "diary" | "social_post" | "other">("chat_log");
  const [corpusRaw, setCorpusRaw] = useState("");
  const [extractedSourceId, setExtractedSourceId] = useState<string | null>(null);
  const [extractedResult, setExtractedResult] = useState<ExtractedCorpusResult | null>(null);
  const [checkedCandidateIdx, setCheckedCandidateIdx] = useState<number[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const syncFormFromPersona = useCallback((p: PersonaRecord) => {
    setName(p.name);
    setRelationLabel(p.relationLabel);
    setBio(p.bio);
    setDisclosureTemplate(p.disclosureTemplate);
    setKeywordsText(p.traits.personalityKeywords.join(", "));
    setTopicsText(p.traits.favoriteTopics.join(", "));
    setCatchphrasesText(p.style.catchphrases.join(", "));
    setSamplesText(p.style.sampleUtterances.join("\n"));
    setWindowStart(p.rhythm.activeWindows[0]?.start ?? "08:00");
    setWindowEnd(p.rhythm.activeWindows[0]?.end ?? "21:30");
    setMaxPostsPerWeek(p.rhythm.maxPostsPerWeek);
    setMinCooldownMinutes(p.rhythm.minCooldownMinutes);
    setAnniversaryDate(p.rhythm.anniversaries[0]?.date ?? "");
    setAnniversaryLabel(p.rhythm.anniversaries[0]?.label ?? "");
    setDefaultPublishMode(p.defaultPublishMode);
  }, []);

  const loadPersonaExtras = useCallback(
    async (personaId: string, q = "") => {
      const [rRes, mRes] = await Promise.all([
        apiFetch<{ rules: GuardrailRuleRecord[] }>(`/api/personas/${personaId}/rules`),
        apiFetch<{ memories: MemoryRecord[] }>(
          `/api/personas/${personaId}/memories${q ? `?q=${encodeURIComponent(q)}` : ""}`,
        ),
      ]);
      setRules(rRes.rules);
      setMemories(mRes.memories);
    },
    [],
  );

  useEffect(() => {
    if (creatingNew) return;
    if (shell.currentPersona) {
      syncFormFromPersona(shell.currentPersona);
      void loadPersonaExtras(shell.currentPersona.id);
    }
  }, [shell.currentPersona, creatingNew, syncFormFromPersona, loadPersonaExtras]);

  const splitComma = (s: string) =>
    s
      .split(/[,，、]/)
      .map((x) => x.trim())
      .filter(Boolean);

  const handleSavePersona = async () => {
    setBusy("save");
    setMsg(null);
    const payload = {
      name: name.trim(),
      relationLabel: relationLabel.trim(),
      bio: bio.trim(),
      disclosureTemplate: disclosureTemplate.trim() || "Echo · 数字回响",
      defaultPublishMode,
      traits: {
        personalityKeywords: splitComma(keywordsText),
        favoriteTopics: splitComma(topicsText),
      },
      style: {
        catchphrases: splitComma(catchphrasesText),
        sampleUtterances: samplesText
          .split(/\r?\n/)
          .map((x) => x.trim())
          .filter(Boolean),
      },
      rhythm: {
        activeWindows: [{ start: windowStart, end: windowEnd }],
        maxPostsPerWeek,
        minCooldownMinutes,
        anniversaries:
          anniversaryDate && anniversaryLabel
            ? [{ date: anniversaryDate.trim(), label: anniversaryLabel.trim() }]
            : [],
      },
    };

    try {
      if (creatingNew || !shell.currentPersona) {
        const res = await apiFetch<{ persona: PersonaRecord }>("/api/personas", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setCreatingNew(false);
        await shell.refreshShell();
        shell.selectPersona(res.persona.id);
        setMsg(`已创建人格档案「${res.persona.name}」，并自动绑定本地沙盒通道。`);
      } else {
        await apiFetch<{ persona: PersonaRecord }>(`/api/personas/${shell.currentPersona.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        await shell.refreshShell();
        setMsg("人格设定与节律配置已保存。");
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleAddRule = async () => {
    if (!shell.currentPersona || !newRulePattern.trim()) return;
    setBusy("rule");
    try {
      await apiFetch(`/api/personas/${shell.currentPersona.id}/rules`, {
        method: "POST",
        body: JSON.stringify({ ruleType: newRuleType, pattern: newRulePattern.trim() }),
      });
      setNewRulePattern("");
      await loadPersonaExtras(shell.currentPersona.id, memQuery);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (!shell.currentPersona) return;
    try {
      await apiFetch(`/api/personas/${shell.currentPersona.id}/rules?ruleId=${encodeURIComponent(ruleId)}`, {
        method: "DELETE",
      });
      await loadPersonaExtras(shell.currentPersona.id, memQuery);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExtractCorpus = async () => {
    if (!shell.currentPersona || !corpusRaw.trim()) return;
    setBusy("extract");
    setMsg(null);
    try {
      const res = await apiFetch<{
        source: { id: string; extracted: ExtractedCorpusResult };
      }>(`/api/personas/${shell.currentPersona.id}/corpus`, {
        method: "POST",
        body: JSON.stringify({
          title: corpusTitle,
          sourceType: corpusType,
          rawText: corpusRaw,
        }),
      });
      setExtractedSourceId(res.source.id);
      setExtractedResult(res.source.extracted);
      setCheckedCandidateIdx(res.source.extracted.memoryCandidates.map((_, i) => i));
      setMsg("语料风格与候选记忆已提炼完成，请勾选确认后入库。");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleConfirmExtracted = async () => {
    if (!shell.currentPersona || !extractedResult) return;
    const selected = extractedResult.memoryCandidates.filter((_, i) => checkedCandidateIdx.includes(i));
    if (selected.length === 0) {
      setMsg("请至少勾选 1 条记忆卡片。");
      return;
    }
    setBusy("confirm-mem");
    try {
      await apiFetch(`/api/personas/${shell.currentPersona.id}/memories`, {
        method: "POST",
        body: JSON.stringify({
          sourceId: extractedSourceId,
          items: selected.map((m) => ({ ...m, isConfirmed: true })),
          mergeStyle: {
            catchphrases: extractedResult.suggestedCatchphrases,
            sampleUtterances: extractedResult.sampleUtterances,
            favoriteTopics: extractedResult.suggestedTopics,
          },
        }),
      });
      setExtractedResult(null);
      setExtractedSourceId(null);
      setCorpusRaw("");
      await Promise.all([shell.refreshShell(), loadPersonaExtras(shell.currentPersona.id, memQuery)]);
      setMsg(`已将 ${selected.length} 条记忆及语言风格合并入档案。`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleAddManualMemory = async () => {
    if (!shell.currentPersona || !manualMemory.trim()) return;
    setBusy("manual-mem");
    try {
      await apiFetch(`/api/personas/${shell.currentPersona.id}/memories`, {
        method: "POST",
        body: JSON.stringify({
          items: [{ content: manualMemory.trim(), tags: ["手动录入"], importance: 4, isConfirmed: true }],
        }),
      });
      setManualMemory("");
      await loadPersonaExtras(shell.currentPersona.id, memQuery);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setCorpusTitle(file.name);
    setCorpusRaw(text.slice(0, 50000));
  };

  const isSealed = !creatingNew && shell.currentPersona?.lifecycleStatus === "sealed";

  return (
    <AppShell
      personas={shell.personas}
      selectedPersonaId={shell.selectedPersonaId}
      onSelectPersona={(id) => {
        setCreatingNew(false);
        shell.selectPersona(id);
      }}
      health={shell.health}
      onSeedDemo={shell.seedDemo}
      seeding={shell.seeding}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">人格与记忆工坊（双轨录入）</h1>
            <p className="text-xs text-[#6f685f]">
              左栏录入性格、作息与红线；右栏导入聊天记录或日记，经人工确认后写入长期记忆。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setCreatingNew(true);
              setName("");
              setRelationLabel("亲友");
              setBio("");
              setSamplesText("");
              setStep(1);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#e5ddd0] bg-[#fffdf9] text-sm hover:bg-[#f3ede3] cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#a65d37]" />
            新建人格档案
          </button>
        </div>

        {msg && (
          <div className="rounded-xl border border-[#e5ddd0] bg-[#fffdf9] px-4 py-2.5 text-sm">{msg}</div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Track A: 4-step Structured Profile */}
          <section className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-medium">
                {creatingNew ? "轨道 A · 新建人格档案" : "轨道 A · 结构化人格档案"}
              </h2>
              {creatingNew && (
                <button
                  type="button"
                  onClick={() => setCreatingNew(false)}
                  className="text-xs text-[#6f685f] hover:underline cursor-pointer"
                >
                  取消新建
                </button>
              )}
            </div>

            <div className="grid grid-cols-4 gap-1.5 bg-[#faf7f2] p-1 rounded-xl border border-[#e5ddd0]">
              {[
                { id: 1, label: "1. 身份标识" },
                { id: 2, label: "2. 性格语癖" },
                { id: 3, label: "3. 作息节律" },
                { id: 4, label: "4. 护栏模式" },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id as 1 | 2 | 3 | 4)}
                  className={`py-1.5 px-2 rounded-lg text-xs transition-colors cursor-pointer ${
                    step === s.id ? "bg-[#a65d37] text-white font-medium" : "text-[#6f685f] hover:text-[#2c2a27]"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {step === 1 && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1 text-xs">
                    <span className="text-[#6f685f]">称呼 / 姓名</span>
                    <input
                      value={name}
                      disabled={isSealed}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="例如：林山"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="text-[#6f685f]">关系标签</span>
                    <input
                      value={relationLabel}
                      disabled={isSealed}
                      onChange={(e) => setRelationLabel(e.target.value)}
                      placeholder="例如：父亲 / 挚友"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                    />
                  </label>
                </div>
                <label className="block space-y-1 text-xs">
                  <span className="text-[#6f685f]">生前简介与生活背景</span>
                  <textarea
                    rows={4}
                    value={bio}
                    disabled={isSealed}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="职业、生前爱好、日常习惯、最看重的事情..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="text-[#6f685f]">透明纪念标识后缀（防误导不知情亲友）</span>
                  <input
                    value={disclosureTemplate}
                    disabled={isSealed}
                    onChange={(e) => setDisclosureTemplate(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                  />
                </label>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-3">
                <label className="block space-y-1 text-xs">
                  <span className="text-[#6f685f]">性格关键词（逗号分隔）</span>
                  <input
                    value={keywordsText}
                    disabled={isSealed}
                    onChange={(e) => setKeywordsText(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="text-[#6f685f]">常聊话题（逗号分隔）</span>
                  <input
                    value={topicsText}
                    disabled={isSealed}
                    onChange={(e) => setTopicsText(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="text-[#6f685f]">口头禅（逗号分隔）</span>
                  <input
                    value={catchphrasesText}
                    disabled={isSealed}
                    onChange={(e) => setCatchphrasesText(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="text-[#6f685f]">本人历史原话 Few-shot 示例（每行一条，最多 5 条）</span>
                  <textarea
                    rows={4}
                    value={samplesText}
                    disabled={isSealed}
                    onChange={(e) => setSamplesText(e.target.value)}
                    placeholder="贴几条他生前发过的真实朋友圈或聊天原话..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                  />
                </label>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1 text-xs">
                    <span className="text-[#6f685f]">活跃开始时间</span>
                    <input
                      type="time"
                      value={windowStart}
                      disabled={isSealed}
                      onChange={(e) => setWindowStart(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="text-[#6f685f]">活跃结束时间</span>
                    <input
                      type="time"
                      value={windowEnd}
                      disabled={isSealed}
                      onChange={(e) => setWindowEnd(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1 text-xs">
                    <span className="text-[#6f685f]">每周发帖上限</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={maxPostsPerWeek}
                      disabled={isSealed}
                      onChange={(e) => setMaxPostsPerWeek(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="text-[#6f685f]">最小冷却（分钟）</span>
                    <input
                      type="number"
                      min={5}
                      value={minCooldownMinutes}
                      disabled={isSealed}
                      onChange={(e) => setMinCooldownMinutes(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1 text-xs">
                    <span className="text-[#6f685f]">重要纪念日（MM-DD）</span>
                    <input
                      value={anniversaryDate}
                      disabled={isSealed}
                      onChange={(e) => setAnniversaryDate(e.target.value)}
                      placeholder="10-15"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="text-[#6f685f]">纪念日说明</span>
                    <input
                      value={anniversaryLabel}
                      disabled={isSealed}
                      onChange={(e) => setAnniversaryLabel(e.target.value)}
                      placeholder="生日纪念"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                    />
                  </label>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <label className="block space-y-1 text-xs">
                  <span className="text-[#6f685f]">默认发布模式</span>
                  <select
                    value={defaultPublishMode}
                    disabled={isSealed}
                    onChange={(e) => setDefaultPublishMode(e.target.value as "review" | "auto")}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                  >
                    <option value="review">草稿审核制（推荐 · 经监护人批准才发布）</option>
                    <option value="auto">自动托管（仍受安全护栏拦截）</option>
                  </select>
                </label>

                {!creatingNew && shell.currentPersona && (
                  <div className="space-y-2 pt-2 border-t border-[#e5ddd0]">
                    <div className="text-xs font-medium flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-[#4f6d5a]" />
                      系统底线与自定义禁忌规则
                    </div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {rules.map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg bg-[#faf7f2] border border-[#e5ddd0]"
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            {r.isSystem && <Lock className="w-3 h-3 text-[#6f685f] shrink-0" />}
                            <span className="truncate">{r.pattern}</span>
                          </span>
                          {!r.isSystem ? (
                            <button
                              type="button"
                              onClick={() => void handleDeleteRule(r.id)}
                              className="text-[#9e4747] hover:opacity-75 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#6f685f] shrink-0">系统锁死</span>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <select
                        value={newRuleType}
                        onChange={(e) =>
                          setNewRuleType(e.target.value as "forbidden_keyword" | "forbidden_topic")
                        }
                        className="px-2 py-1.5 text-xs rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                      >
                        <option value="forbidden_keyword">禁忌词</option>
                        <option value="forbidden_topic">禁忌话题</option>
                      </select>
                      <input
                        value={newRulePattern}
                        onChange={(e) => setNewRulePattern(e.target.value)}
                        placeholder="添加禁谈人名或话题..."
                        className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                      />
                      <button
                        type="button"
                        disabled={busy === "rule"}
                        onClick={() => void handleAddRule()}
                        className="px-3 py-1.5 rounded-lg bg-[#2c2a27] text-white text-xs cursor-pointer"
                      >
                        添加
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={busy === "save" || isSealed || !name.trim() || !bio.trim()}
              onClick={() => void handleSavePersona()}
              className="w-full py-2.5 rounded-xl bg-[#a65d37] text-white text-sm font-medium hover:bg-[#8d4d2c] disabled:opacity-50 cursor-pointer"
            >
              {busy === "save"
                ? "正在保存..."
                : creatingNew
                  ? "创建人格档案并生成沙盒通道"
                  : "保存当前人格设定"}
            </button>
          </section>

          {/* Track B: Corpus Extraction & Memory Management */}
          <section className="space-y-6">
            <div className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-medium">轨道 B · 历史语料提炼风格与记忆</h2>
                <label className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border border-[#e5ddd0] bg-[#faf7f2] cursor-pointer hover:bg-[#f3ede3]">
                  <Upload className="w-3.5 h-3.5" />
                  导入 TXT/MD/JSON
                  <input
                    type="file"
                    accept=".txt,.md,.json"
                    className="hidden"
                    onChange={(e) => void handleFileUpload(e.target.files?.[0])}
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  value={corpusTitle}
                  onChange={(e) => setCorpusTitle(e.target.value)}
                  placeholder="语料名称"
                  className="px-3 py-1.5 text-xs rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                />
                <select
                  value={corpusType}
                  onChange={(e) =>
                    setCorpusType(e.target.value as "chat_log" | "diary" | "social_post" | "other")
                  }
                  className="px-3 py-1.5 text-xs rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                >
                  <option value="chat_log">微信 / 聊天记录</option>
                  <option value="diary">日记 / 随笔</option>
                  <option value="social_post">过往朋友圈 / 动态</option>
                  <option value="other">其他文本</option>
                </select>
              </div>

              <textarea
                rows={4}
                value={corpusRaw}
                disabled={!shell.currentPersona || isSealed}
                onChange={(e) => setCorpusRaw(e.target.value)}
                placeholder="粘贴几段逝者生前的聊天记录、朋友圈或日记内容（至少 10 字）..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
              />

              <button
                type="button"
                disabled={busy === "extract" || !shell.currentPersona || corpusRaw.trim().length < 10 || isSealed}
                onClick={() => void handleExtractCorpus()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2c2a27] text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {busy === "extract" ? "正在提炼..." : "AI 提炼风格与记忆候选"}
              </button>

              {extractedResult && (
                <div className="mt-3 rounded-xl border border-[#a65d37]/30 bg-[#faf7f2] p-4 space-y-3">
                  <div className="text-xs font-medium text-[#a65d37]">
                    提炼预览（勾选确认后才正式入库）
                  </div>
                  <div className="text-xs text-[#6f685f]">
                    建议口头禅：{extractedResult.suggestedCatchphrases.join("、") || "无"}
                  </div>
                  <div className="space-y-1.5">
                    {extractedResult.memoryCandidates.map((m, idx) => (
                      <label key={idx} className="flex items-start gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checkedCandidateIdx.includes(idx)}
                          onChange={(e) =>
                            setCheckedCandidateIdx((prev) =>
                              e.target.checked ? [...prev, idx] : prev.filter((x) => x !== idx),
                            )
                          }
                          className="mt-0.5"
                        />
                        <span>
                          {m.content}
                          {m.tags.length > 0 && (
                            <span className="ml-1.5 text-[#6f685f]">[{m.tags.join("/")}]</span>
                          )}
                        </span>
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={busy === "confirm-mem"}
                    onClick={() => void handleConfirmExtracted()}
                    className="px-3.5 py-1.5 rounded-lg bg-[#a65d37] text-white text-xs font-medium cursor-pointer"
                  >
                    {busy === "confirm-mem" ? "正在入库..." : "确认勾选记忆并合并风格"}
                  </button>
                </div>
              )}
            </div>

            {/* Confirmed Memory Bank */}
            <div className="rounded-2xl border border-[#e5ddd0] bg-[#fffdf9] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-medium">已确认长期记忆库（{memories.length}）</h2>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#6f685f] absolute left-2.5 top-2" />
                  <input
                    value={memQuery}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMemQuery(val);
                      if (shell.currentPersona) {
                        void loadPersonaExtras(shell.currentPersona.id, val);
                      }
                    }}
                    placeholder="搜索记忆..."
                    className="pl-7 pr-3 py-1 text-xs rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                  />
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  value={manualMemory}
                  disabled={!shell.currentPersona || isSealed}
                  onChange={(e) => setManualMemory(e.target.value)}
                  placeholder="快速手写补充一条确认记忆..."
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-[#e5ddd0] bg-[#faf7f2]"
                />
                <button
                  type="button"
                  disabled={busy === "manual-mem" || !manualMemory.trim() || !shell.currentPersona}
                  onClick={() => void handleAddManualMemory()}
                  className="px-3 py-1.5 rounded-lg border border-[#e5ddd0] bg-[#faf7f2] text-xs cursor-pointer"
                >
                  录入
                </button>
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto">
                {memories.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[#6f685f]">暂无匹配记忆</div>
                ) : (
                  memories.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl border border-[#e5ddd0] bg-[#faf7f2] p-3 text-xs space-y-1"
                    >
                      <div className="text-[#2c2a27]">{m.content}</div>
                      <div className="flex items-center gap-2 text-[#6f685f]">
                        <span>重要度 {m.importance}/5</span>
                        {m.eventDate && <span>纪念日 {m.eventDate}</span>}
                        {m.tags.map((t) => (
                          <span key={t} className="px-1.5 py-0.2 rounded bg-[#e9e0d2]">
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
