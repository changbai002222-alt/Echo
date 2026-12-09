"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Feather, FileCheck2, Flame, MessageSquareHeart, Sparkles } from "lucide-react";
import type { HealthResponse, PersonaRecord } from "@/lib/echo-client";

interface AppShellProps {
  personas: PersonaRecord[];
  selectedPersonaId: string;
  onSelectPersona: (id: string) => void;
  health: HealthResponse | null;
  onSeedDemo?: () => void;
  seeding?: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: "/", label: "总览与封存台", icon: Flame },
  { href: "/studio", label: "人格与记忆工坊", icon: Feather },
  { href: "/reviews", label: "待审草稿箱", icon: FileCheck2 },
  { href: "/timeline", label: "回响时间线与平台", icon: MessageSquareHeart },
];

export function AppShell({
  personas,
  selectedPersonaId,
  onSelectPersona,
  health,
  onSeedDemo,
  seeding,
  children,
}: AppShellProps) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen flex flex-col">
      {health?.isMockLlm && (
        <div className="bg-[#f3ede3] border-b border-[#e5ddd0] px-4 py-2 text-xs text-[#6f685f] text-center">
          当前运行在 <strong>本地模拟模型（MockLLMProvider）</strong> 模式下，无需外部 API Key 即可完整体验建档、记忆检索、护栏拦截与沙盒回响；在{" "}
          <code className="px-1 py-0.5 rounded bg-[#e9e0d2] text-[#2c2a27]">.env</code> 填入{" "}
          <code className="px-1 py-0.5 rounded bg-[#e9e0d2] text-[#2c2a27]">ECHO_LLM_API_KEY</code> 即可切换真实大模型。
        </div>
      )}

      <header className="sticky top-0 z-20 bg-[#fffdf9]/90 backdrop-blur border-b border-[#e5ddd0]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-full bg-[#a65d37]/15 text-[#a65d37] flex items-center justify-center font-semibold">
                回
              </span>
              <div>
                <div className="font-semibold tracking-wide text-[#2c2a27] leading-tight">
                  Echo · 回响
                </div>
                <div className="text-[11px] text-[#6f685f]">数字生命延续与社交护栏台</div>
              </div>
            </Link>

            <nav className="hidden md:flex items-center gap-1">
              {NAV_ITEMS.map((item) => {
                const active = pathname === item.href;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-colors ${
                      active
                        ? "bg-[#a65d37]/12 text-[#a65d37] font-medium"
                        : "text-[#6f685f] hover:text-[#2c2a27] hover:bg-[#f3ede3]"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {personas.length > 0 ? (
              <select
                value={selectedPersonaId}
                onChange={(e) => onSelectPersona(e.target.value)}
                className="text-sm rounded-lg border border-[#e5ddd0] bg-[#faf7f2] px-3 py-1.5 text-[#2c2a27] focus:outline-none focus:border-[#a65d37]"
              >
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}（{p.relationLabel}）
                  </option>
                ))}
              </select>
            ) : (
              onSeedDemo && (
                <button
                  type="button"
                  onClick={onSeedDemo}
                  disabled={seeding}
                  className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg bg-[#a65d37] text-white hover:bg-[#8d4d2c] disabled:opacity-60 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  {seeding ? "正在初始化..." : "加载示例档案（林山）"}
                </button>
              )
            )}
          </div>
        </div>

        <nav className="md:hidden flex items-center gap-1 px-4 pb-2 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap px-3 py-1 rounded-md text-xs ${
                  active ? "bg-[#a65d37]/12 text-[#a65d37] font-medium" : "text-[#6f685f]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6">{children}</main>
    </div>
  );
}
