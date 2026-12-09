# Echo（回响）

> 把一个人的性格、语言神韵与生活记忆保存下来，在安全护栏与监护人控制下，以符合其生前作息的节律在社交平台延续温和而克制的数字回响。  
> 仓库地址：<https://github.com/changbai002222-alt/Echo>

---

## 核心特性（MVP）

1. **双轨人格录入（`/studio`）**
   - **轨道 A（4 步结构化档案）**：身份标识、性格与口头禅/本人原话 Few-shot、活跃时段与纪念日、发布模式与禁忌规则。
   - **轨道 B（历史语料 AI 提炼）**：支持粘贴或导入 `.txt` / `.md` / `.json` 聊天记录、日记或旧动态，提炼风格特征与候选记忆卡片，经家属勾选确认后才正式入库。
2. **四层拟人化生成与生活节律引擎**
   - 结合性格指纹 + 本人原话示例 + SQLite FTS5 全文与纪念日记忆召回 + 家属修改校准样本生成内容；系统指令禁止编造逝者当下的现实生活活动。
   - 独立轻节律守护进程（`src/worker/index.ts`）按活跃时段、每周发文上限、冷却间隔与 30 分钟幂等槽位调度。
3. **双模式发布审核与三道硬安全护栏（`/reviews` 与 `/`）**
   - 支持切换 **`review`（默认草稿审核制）** 与 **`auto`（自动托管）**，支持平台通道独立覆盖；监护人润色修改的文案自动沉淀为风格校准样本。
   - **不可关闭系统底线**：拦截图谋借钱/转账、索要验证码/银行卡隐私、冒充生者签合同或现实承诺、自伤诱导；支持自定义禁忌词/话题与透明纪念标识。
   - **一键静默封存**：支持即时暂停（`paused`）与不可逆永久封存（`sealed`），封存后自动驳回未发布草稿并进入只读纪念态。
4. **多平台插件协议 + 内置本地沙盒时间线（`/timeline`）**
   - 所有外部社交平台遵循统一的 `PlatformAdapter` 接口（`src/adapters/types.ts`）；内置 `SandboxAdapter` 完整模拟发帖、亲友留言互动与自动/审核回复闭环。

---

## 技术栈

- **全栈框架**：Next.js 15（App Router）+ React 19 + TypeScript + Tailwind CSS v4
- **存储与检索**：Node.js v24 内置 `node:sqlite`（WAL 模式 + `busy_timeout=5000` + 原生 FTS5 全文检索），零 C++ 编译依赖
- **大模型接入**：统一 `LLMProvider` 接口，支持 OpenAI 兼容协议（Gemini / DeepSeek / OpenAI / Ollama），未配置 Key 时自动回退到可确定运行的 `MockLLMProvider`
- **测试**：Vitest

---

## 快速开始

### 1. 环境准备
需要 **Node.js 24.x**（内置 `node:sqlite`）：

```bash
cp .env.example .env
npm install
```

- 默认 `.env` 使用 `ECHO_LLM_PROVIDER=mock`，无需任何 API Key 即可体验完整建档、提炼、护栏拦截、审核与沙盒互动闭环。
- 如需接入真实大模型，编辑 `.env` 设置 `ECHO_LLM_PROVIDER=openai_compatible`、`ECHO_LLM_BASE_URL`、`ECHO_LLM_API_KEY` 与 `ECHO_LLM_MODEL`。

### 2. 启动开发服务（Web 控制台 + 独立节律 Worker）

```bash
npm run dev
```

打开浏览器访问 <http://localhost:3000>，点击 **「一键体验示例档案（父亲 · 林山）」** 即可开始体验。

### 3. 测试、类型检查与构建

```bash
npm run test       # 运行 Vitest 单元测试与契约测试
npm run typecheck  # TypeScript 严格类型检查
npm run build      # Next.js 生产构建
```

---

## 目录结构

```text
Echo/
├── docs/superpowers/specs/   # 设计规格文档
├── src/
│   ├── adapters/             # PlatformAdapter 协议、注册表与 SandboxAdapter
│   ├── app/                  # Next.js 4 大视图与 REST Route Handlers
│   ├── components/           # 公共导航壳与 UI 组件
│   ├── core/                 # 纯 TS 核心引擎（llm, persona, memory, rhythm, guardrails, pipeline）
│   ├── db/                   # SQLite (WAL) 客户端、表结构与 FTS5 分词检索
│   ├── lib/                  # 前端 API 封装与共享状态 Hook
│   └── worker/               # 独立常驻节律守护进程
└── tests/                    # Vitest 测试套件
```
