# Echo（回响）MVP 设计规格文档

> 日期：2026-12-09  
> 状态：待审阅（Spec Review）  
> 仓库地址：<https://github.com/changbai002222-alt/Echo>

---

## 一、产品定位与 MVP 边界

### 1.1 核心目标
**Echo（回响）** 是一套面向亲友与监护人的数字生命延续系统：通过结构化录入逝者生前的性格、作息与表达习惯，并结合历史语料提炼记忆与语言指纹，让 AI 在安全护栏与监护人控制下，以符合本人风格的节奏在社交平台延续表达与互动。

### 1.2 第一版 MVP 范围
1. **双轨人格录入**：4 步结构化档案引导 + 历史文本语料（TXT / Markdown / JSON）自动提炼风格指纹与长期记忆卡片（经家属勾选确认后入库）。
2. **拟人化生成与生活节律引擎**：四层上下文组装（风格指纹 + 本人原话 Few-shot + FTS5 关联记忆召回 + 家属润色校准样本），按设定的活跃时段、频率上限与随机抖动调度发言。
3. **双模式发布审核与三道硬安全护栏**：支持平台级/人格级切换 `review`（默认草稿审核制）与 `auto`（自动托管）；内置不可关闭系统底线规则、自定义禁忌词与透明纪念标识；支持 `active` / `paused` / `sealed` 一键封存总开关。
4. **多平台适配器协议与内置本地沙盒**：定义统一的 `PlatformAdapter` 插件接口与 `AdapterRegistry`，第一版提供完整可用的 `SandboxAdapter`（本地沙盒社交时间线，支持模拟亲友留言互动）。
5. **全栈 TypeScript 产品骨架**：Next.js（App Router）Web 控制台 + 独立轻量节律 `worker` 进程 + Drizzle ORM（SQLite WAL + FTS5）。

### 1.3 明确的非目标（MVP 阶段不做）
- 不逆向破解或绕过微信、小红书、微博等私有客户端风控协议（外部真实平台作为后续遵循 `PlatformAdapter` 契约的独立插件扩展）。
- 不引入重型外部向量数据库（第一版使用 SQLite FTS5 全文检索 + 时间/标签加权召回，保持单机零外部服务依赖）。
- 不实现多租户商业计费、复杂 RBAC 权限体系或音视频/语音克隆合成。

---

## 二、系统分层与目录架构

项目采用方案 A：**Next.js 全栈应用 + 独立轻量节律 Worker + Drizzle ORM (SQLite)**，所有源码置于 `src/` 下并保持单向依赖边界：

```text
Echo/
├── docs/
│   └── superpowers/
│       └── specs/
│           └── 2026-12-09-echo-mvp-design.md
├── src/
│   ├── db/                    # Drizzle schema、SQLite 连接（WAL）、FTS5 检索封装
│   │   ├── client.ts
│   │   ├── schema.ts
│   │   └── fts.ts
│   ├── core/                  # 纯 TypeScript 领域引擎（零 Next.js / React 依赖）
│   │   ├── llm/               # 统一模型接口、OpenAI 兼容客户端、MockLLMProvider
│   │   ├── persona/           # 人格档案管理、语料切块与风格/记忆提炼、Prompt 组装
│   │   ├── memory/            # 记忆入库、FTS5 + 标签 + 纪念日权重召回
│   │   ├── rhythm/            # 生活作息判定、冷却间隔、随机抖动、触发器决策
│   │   ├── guardrails/        # 不可关闭底线规则、自定义禁忌词、语义复检、透明标识拼接
│   │   └── pipeline/          # 端到端业务编排：起草 -> 护栏审查 -> 审核/发布状态机
│   ├── adapters/              # 多平台插件协议与实现
│   │   ├── types.ts           # PlatformAdapter 接口契约与事件类型
│   │   ├── registry.ts        # AdapterRegistry 插件注册与查询
│   │   └── sandbox/           # SandboxAdapter（基于 sandbox_timeline 表）
│   ├── worker/                # 独立常驻节律守护进程（轮询作息触发与沙盒新评论）
│   │   └── index.ts
│   └── app/                   # Next.js App Router 控制台页面与 REST Route Handlers
│       ├── api/               # REST API 端点
│       └── ...                # 4 大核心管理视图
├── tests/                     # Vitest 单元测试、适配器契约测试与核心状态机测试
└── drizzle.config.ts
```

**依赖规则**：
- `src/core/` 只能依赖 `src/db/` 与 `src/adapters/types.ts`（不直接依赖 `src/app/` 或具体某一个平台实现）。
- `src/adapters/*` 只依赖 `src/adapters/types.ts` 与所需存储/协议客户端。
- `src/app/` 与 `src/worker/` 通过调用 `src/core/` 与 `AdapterRegistry` 完成所有动作，禁止在前端组件或路由里散落手写 Prompt 或绕过 `GuardrailEngine` 直接发布内容。

---

## 三、数据模型设计（Drizzle ORM + SQLite WAL + FTS5）

SQLite 启动时强制开启：
- `PRAGMA journal_mode = WAL;`
- `PRAGMA busy_timeout = 5000;`
- `PRAGMA foreign_keys = ON;`

共包含 **7 张核心业务表 + 2 张辅助支撑表（`style_calibrations`、`worker_ticks`）+ 1 张 `memories_fts` 虚拟表**：

### 3.1 `personas`（逝者人格档案）
| 字段 | 类型 / 枚举 | 说明 |
|---|---|---|
| `id` | `text` PK | UUID |
| `name` | `text` NOT NULL | 称呼 / 姓名 |
| `relation_label` | `text` NOT NULL | 创建者与逝者关系（如“父亲”“挚友”） |
| `bio` | `text` NOT NULL | 生前简介与背景故事 |
| `traits_json` | `text` NOT NULL | JSON：性格关键词、健谈度、价值观、常聊话题 |
| `style_json` | `text` NOT NULL | JSON：口头禅、句长偏好、标点/emoji 习惯、3～5 条本人原话 Few-shot |
| `rhythm_json` | `text` NOT NULL | JSON：时区、活跃时段（如 `07:30-09:30`, `20:00-22:30`）、每周最大发文数、最小冷却分钟数、纪念日列表 |
| `default_publish_mode` | `text` (`review` \| `auto`) | 默认 `'review'`（草稿审核制） |
| `lifecycle_status` | `text` (`active` \| `paused` \| `sealed`) | 默认 `'active'`；`'sealed'` 为不可逆永久封存态 |
| `disclosure_template` | `text` NOT NULL | 透明纪念标识模板（如 `"Echo · 数字回响"`） |
| `created_at` / `updated_at` | `integer` (epoch ms) | 创建与更新时间 |

### 3.2 `corpus_sources`（原始语料导入记录）
| 字段 | 类型 / 枚举 | 说明 |
|---|---|---|
| `id` | `text` PK | UUID |
| `persona_id` | `text` FK -> `personas.id` | 所属人格 |
| `title` | `text` NOT NULL | 语料标题或文件名 |
| `source_type` | `text` (`chat_log` \| `diary` \| `social_post` \| `other`) | 来源分类 |
| `raw_text` | `text` NOT NULL | 导入的原始文本 |
| `extracted_json` | `text` | LLM 提炼出的候选风格与候选记忆草稿 |
| `status` | `text` (`imported` \| `extracted` \| `confirmed`) | 处理进度 |
| `created_at` | `integer` | 导入时间 |

### 3.3 `memories` 与 `memories_fts`（长期记忆与全文索引）
| 字段 | 类型 / 枚举 | 说明 |
|---|---|---|
| `id` | `text` PK | UUID |
| `persona_id` | `text` FK -> `personas.id` | 所属人格 |
| `source_id` | `text` FK -> `corpus_sources.id` NULLABLE | 关联来源语料（手动添加则为 `NULL`） |
| `content` | `text` NOT NULL | 精炼后的单条记忆内容 |
| `tags_json` | `text` NOT NULL | JSON 数组：主题标签、相关人物 |
| `event_date` | `text` NULLABLE | `MM-DD` 或 `YYYY-MM-DD`，用于纪念日/节气加权召回 |
| `importance` | `integer` NOT NULL | `1..5` 重要度权重 |
| `is_confirmed` | `integer` (0/1) | 家属确认标记，仅 `1` 参与检索召回 |
| `created_at` | `integer` | 入库时间 |

- **`memories_fts`（SQLite FTS5 虚拟表）**：同步索引 `memory_id`、`persona_id`、`content`、`tags_text`，支持带词元切分的全文检索（中文场景配合二元切分辅助函数或规范化分词索引，保证中英文都能命中）。

### 3.4 `guardrail_rules`（禁忌与安全规则）
| 字段 | 类型 / 枚举 | 说明 |
|---|---|---|
| `id` | `text` PK | UUID |
| `persona_id` | `text` FK NULLABLE | `NULL` 表示系统全局不可关闭底线规则 |
| `rule_type` | `text` (`system_hardline` \| `forbidden_keyword` \| `forbidden_topic`) | 规则类别 |
| `pattern` | `text` NOT NULL | 关键词、正则或自然语言禁忌描述 |
| `is_system` | `integer` (0/1) | 系统规则为 `1`，接口禁止删除或关闭 |
| `enabled` | `integer` (0/1) | 自定义规则支持启停 |
| `created_at` | `integer` | 创建时间 |

### 3.5 `platform_accounts`（平台适配器绑定）
| 字段 | 类型 / 枚举 | 说明 |
|---|---|---|
| `id` | `text` PK | UUID |
| `persona_id` | `text` FK -> `personas.id` | 所属人格 |
| `adapter_id` | `text` NOT NULL | 适配器 ID（MVP 内置 `'sandbox'`） |
| `account_label` | `text` NOT NULL | 显示名称（如“本地回响空间”） |
| `publish_mode_override` | `text` (`inherit` \| `review` \| `auto`) | 默认 `'inherit'`，可单独覆盖人格默认模式 |
| `config_json` | `text` NOT NULL | 平台特定非敏感配置（如最大字数、冷却策略、是否附加透明后缀） |
| `credentials_ref` | `text` NULLABLE | 外部平台凭据环境变量键名或加密引用 |
| `last_cursor` | `text` NULLABLE | 评论/事件拉取游标 |
| `enabled` | `integer` (0/1) | 通道总开关 |
| `created_at` | `integer` | 创建时间 |

### 3.6 `content_drafts`（内容起草与审核状态机）
| 字段 | 类型 / 枚举 | 说明 |
|---|---|---|
| `id` | `text` PK | UUID |
| `persona_id` | `text` FK -> `personas.id` | 所属人格 |
| `platform_account_id` | `text` FK -> `platform_accounts.id` | 目标发布通道 |
| `kind` | `text` (`post` \| `reply`) | 主动动态或回复评论 |
| `trigger_type` | `text` (`rhythm_daily` \| `anniversary` \| `incoming_comment` \| `manual`) | 触发原因 |
| `reply_to_external_id` | `text` NULLABLE | 回复目标外部事件 ID |
| `recalled_memory_ids_json` | `text` NOT NULL | 本次生成引用的 `memories.id` 列表，方便审核追溯 |
| `generated_text` | `text` NOT NULL | 模型原始输出文本 |
| `final_text` | `text` NOT NULL | 最终拟发/已发文本（含透明标识或家属润色结果） |
| `guardrail_status` | `text` (`passed` \| `blocked`) | 护栏审查结果 |
| `guardrail_reason` | `text` NULLABLE | 拦截命中的规则说明 |
| `status` | `text` | `pending_review` \| `approved` \| `edited` \| `rejected` \| `published` \| `publish_failed` \| `blocked` |
| `external_post_id` | `text` NULLABLE | 发布成功后的外部帖子 ID |
| `error_message` | `text` NULLABLE | 发布失败原因（用于界面重试） |
| `created_at` / `reviewed_at` / `published_at` | `integer` | 关键时间节点 |

### 3.7 `sandbox_timeline`（本地沙盒社交时间线）
| 字段 | 类型 / 枚举 | 说明 |
|---|---|---|
| `id` | `text` PK | UUID |
| `platform_account_id` | `text` FK -> `platform_accounts.id` | 所属沙盒账号 |
| `parent_id` | `text` NULLABLE | `NULL` 为主动态；非空为该动态下的评论/回复 |
| `author_role` | `text` (`echo` \| `visitor`) | `'echo'` 表示 AI 逝者人格；`'visitor'` 表示模拟亲友 |
| `author_name` | `text` NOT NULL | 作者昵称（如“父亲 · 数字回响”或“发小阿明”） |
| `body` | `text` NOT NULL | 正文内容 |
| `draft_id` | `text` FK -> `content_drafts.id` NULLABLE | 关联审核记录 |
| `created_at` | `integer` | 发布时间 |

### 3.8 `style_calibrations`（家属修改校准样本）
| 字段 | 类型 / 枚举 | 说明 |
|---|---|---|
| `id` | `text` PK | UUID |
| `persona_id` | `text` FK -> `personas.id` | 所属人格 |
| `draft_id` | `text` FK -> `content_drafts.id` | 来源草稿 |
| `original_text` | `text` NOT NULL | AI 原稿 |
| `edited_text` | `text` NOT NULL | 家属润色后文本 |
| `created_at` | `integer` | 记录时间 |

### 3.9 `worker_ticks`（节律调度幂等锁与日志）
| 字段 | 类型 / 枚举 | 说明 |
|---|---|---|
| `id` | `text` PK | 幂等键（如 `${personaId}:${slotKey}`） |
| `persona_id` | `text` FK -> `personas.id` | 所属人格 |
| `tick_type` | `text` (`rhythm_post` \| `poll_events`) | 调度类型 |
| `outcome` | `text` NOT NULL | `created_draft` \| `published` \| `skipped_window` \| `skipped_cooldown` \| `skipped_sealed` \| `error` |
| `detail` | `text` NULLABLE | 简要说明 |
| `created_at` | `integer` | 执行时间戳 |

---

## 四、双轨人格录入流程

### 4.1 轨道 A：4 步引导式档案录入
1. **步骤 1 · 基础身份与透明标识**：填写称呼、关系标签、生前简介、透明纪念标识文案（默认 `"Echo · 数字回响"`）。
2. **步骤 2 · 性格与表达指纹**：选择性格维度（内敛/热情、幽默/沉稳）、常见关注话题、口头禅、句式长度偏好、是否使用表情符号，以及手动补充 1～5 条代表性原话。
3. **步骤 3 · 作息与生活节律**：配置时区、每日活跃时段窗口、每周发帖上限、两次发言最小冷却时间，以及重要纪念日（生日、忌日、家庭纪念日）。
4. **步骤 4 · 发布模式与禁忌红线**：设定默认发布模式（默认 `review`），并添加自定义禁忌词与不愿触及的话题/人物。

### 4.2 轨道 B：历史语料导入与 AI 提炼
1. 支持直接粘贴或上传 `.txt` / `.md` / `.json` 文本（如聊天记录、微博备份、个人随笔）。
2. 服务端将长文本按字符上限切块（每块 3,000 字，保留上下文重叠），调用 `PersonaExtractor` 提炼：
   - 表达习惯建议（补充口头禅、常用句式、真实原话候选 Few-shot）；
   - 结构化记忆卡片候选列表（含内容、人物/主题标签、日期线索、重要度 `1..5`）。
3. **人工确认门禁**：提炼结果默认仅保存在 `corpus_sources.extracted_json`，经家属在界面预览、编辑与勾选后，才正式写入 `memories`（`is_confirmed = 1`）并合并入 `personas.style_json`，避免错误提取污染人格。

---

## 五、拟人化生成与生活节律引擎

### 5.1 四层上下文组装（`PersonaPromptBuilder`）
每次生成动态或回复时，严格按以下四层拼装输入给大模型：
1. **人格设定与风格指纹**：基础人设、表达节奏、口头禅、标点/emoji 偏好，以及从真实语料中抽取的 **3～5 条本人原话 Few-shot**。
2. **精准记忆召回**：以触发主题、日期或亲友评论正文为检索词，从已确认的 `memories` 中按 FTS5 相关性 + 纪念日匹配 + `importance` 权重召回最多 **5 条**记忆；若无强相关记忆，只给通用背景，绝不胡编细节。
3. **家属润色校准参考**：读取最近 **3 条** `style_calibrations`（`AI 原稿 -> 家属修改稿`）作为风格微调示范。
4. **视角与诚实约束**：系统指令强制规定——禁止虚构逝者当前正在从事的现实生活事件（如“我今天刚去了机场/医院”“我刚给你转了账”），应自然呈现“回响视角”的回忆、日常感触与对亲友的回应。

### 5.2 生活节律判定（`RhythmEngine`）
每次 Worker 调度（或界面点击「推进一次节律」）按顺序校验：
1. **封存与启停检查**：`personas.lifecycle_status !== 'active'` 时直接跳过；若为 `'sealed'` 则永久静默。
2. **活跃时段检查**：判断当前时间是否落在 `rhythm_json` 设定的活跃时间窗口内。
3. **频次与冷却检查**：检查近 7 天已发布/待审数量是否低于每周上限，且距上次发布/起草已超过最小冷却时间。
4. **幂等槽位与随机抖动**：按 30 分钟时间槽生成幂等键写入 `worker_ticks`（防止多进程或重启重复起草），结合确定性/随机触发概率决定本次是否起草日常随想，或在命中当天纪念日时提高触发权重。

---

## 六、发布审核状态机与三道硬安全护栏

### 6.1 状态机流转规则
有效发布模式按优先级解析：`platform_account.publish_mode_override !== 'inherit' ? platform_account.publish_mode_override : persona.default_publish_mode`。

- 生成文案先经过 `GuardrailEngine.evaluate(...)`：
  - **未通过**：状态直接设为 `blocked`，写入 `guardrail_reason`，无论当前是 `review` 还是 `auto` 模式均**禁止发布**。
  - **通过**：按平台/人格拼接透明纪念标识（如尚未包含且平台允许长度范围内）。
    - 若解析模式为 `review`：入库为 `pending_review`，等待监护人在草稿箱处理：
      - **直接批准** -> 调 `PlatformAdapter` 发布 -> 成功则 `published` / 失败则 `publish_failed`（保留 `error_message` 支持重试）；
      - **润色后批准** -> 更新 `final_text`，写入 `style_calibrations`，再调 `PlatformAdapter` 发布；
      - **拒绝** -> 状态设为 `rejected`。
    - 若解析模式为 `auto`：直接进入发布流程 -> 成功 `published` / 失败 `publish_failed`。

### 6.2 三道硬安全护栏（`GuardrailEngine`）
1. **系统不可关闭底线（规则预筛 + LLM 语义复检）**：
   - 拦截维度：索取钱财/转账/借贷、索要银行卡/验证码/隐私信息、冒充生者签合同或做现实医疗/法律/财务承诺、诱导自伤或极端情绪。
   - 双重保障：先过本地关键词与正则快筛，再由独立安全审查 Prompt 做语义判断；若使用 `MockLLMProvider` 离线运行，本地规则库同样完整生效。
2. **自定义禁忌与透明标识**：
   - 命中家属配置的 `forbidden_keyword` / `forbidden_topic` 即阻断进入 `blocked`。
   - 发布前自动校验并附加受控透明标识，防止外部不知情用户误以为是真人在世操作。
3. **一键静默封存总开关**：
   - `active -> paused`：立即停止所有 Worker 调度与自动发布，待审草稿保留，可随时恢复为 `active`。
   - `active / paused -> sealed`：进入永久只读纪念态——自动将所有未发布的 `pending_review` / `approved` / `edited` / `publish_failed` 草稿置为 `rejected`（理由：`persona_sealed`）、禁用全部 `platform_accounts` 的自动触发、界面隐藏发布入口，API 拒绝任何恢复 `active` 的请求，仅保留既有时间线与记忆供浏览缅怀。

---

## 七、多平台适配器协议与内置 `SandboxAdapter`

### 7.1 统一插件契约（`src/adapters/types.ts`）
```ts
export interface PlatformAccountConfig {
  id: string;
  personaId: string;
  adapterId: string;
  accountLabel: string;
  config: {
    appendDisclosure?: boolean;
    maxTextLength?: number;
  };
  credentialsRef?: string | null;
  lastCursor?: string | null;
}

export interface IncomingComment {
  externalEventId: string;
  parentExternalPostId: string;
  authorName: string;
  body: string;
  createdAt: number;
}

export interface PlatformAdapter {
  readonly id: string;
  readonly displayName: string;
  readonly capabilities: {
    canPost: boolean;
    canReply: boolean;
    canPollComments: boolean;
    maxTextLength: number;
  };
  healthCheck(account: PlatformAccountConfig): Promise<{ ok: boolean; detail?: string }>;
  publishPost(input: { text: string; account: PlatformAccountConfig }): Promise<{ externalId: string; url?: string }>;
  fetchIncomingEvents(
    account: PlatformAccountConfig,
    sinceCursor?: string | null,
  ): Promise<{ events: IncomingComment[]; nextCursor?: string }>;
  replyToEvent(input: {
    externalEventId: string;
    text: string;
    account: PlatformAccountConfig;
  }): Promise<{ externalId: string }>;
}
```

### 7.2 `AdapterRegistry` 与 `SandboxAdapter`
- **`AdapterRegistry`**：单例注册表，按 `adapter_id` 返回对应实现；未知 `adapter_id` 返回显式错误，方便未来热插 Bluesky、X、Telegram 或基于 `cua-driver` 的浏览器适配器。
- **`SandboxAdapter`（`id = "sandbox"`）**：
  - `publishPost`：向 `sandbox_timeline` 插入一条 `author_role = 'echo'` 的主动态；
  - `fetchIncomingEvents`：读取 `created_at > Number(sinceCursor || 0)` 且 `author_role = 'visitor'` 的访客评论；
  - `replyToEvent`：向指定主动态插入一条 `author_role = 'echo'` 的回复。

---

## 八、Web 控制台 4 大视图与 API 契约

### 8.1 4 大核心视图（App Router 页面）
1. **`/` 总览与封存台（Dashboard）**：显示当前人格状态徽标（活跃 / 暂停 / 封存）、今日活跃时段与本周发帖计数、待审草稿快捷数、一键切换「暂停 / 恢复」与二次确认「永久封存」开关，以及一键「立即生成一条动态草稿 / 推进一次节律」调试按钮。
2. **`/studio` 人格与记忆工坊（Persona & Memory Studio）**：双栏布局——左栏 4 步引导编辑人格/作息/禁忌；右栏历史语料导入与 AI 提炼卡片确认区，以及已入库记忆检索与管理列表。
3. **`/reviews` 待审草稿箱（Review Queue）**：按状态筛选草稿，展示拟发文本、触发源、本次召回的记忆摘要与护栏检查结论；支持「批准发布」「编辑润色并发布」「拒绝」「失败重试」。
4. **`/timeline` 回响时间线与平台管理（Timeline & Adapters）**：上半区展示本地沙盒朋友圈时间线，支持输入亲友昵称发表模拟评论并立即触发回响回复流程；下半区列出已注册适配器健康检查状态、通道启停与 `inherit` / `review` / `auto` 独立模式开关。

### 8.2 关键 REST API Route Handlers
| 路径 | 方法 | 用途 |
|---|---|---|
| `/api/health` | `GET` | 检查 SQLite、Worker 心跳与适配器健康状态 |
| `/api/personas` | `GET`, `POST` | 查询人格列表 / 创建新人格（自动绑定默认 `sandbox` 通道与系统护栏） |
| `/api/personas/[id]` | `GET`, `PATCH` | 更新人格档案、作息或默认发布模式 |
| `/api/personas/[id]/lifecycle` | `POST` | 切换 `active` / `paused` / `sealed`（封存需带确认标识且不可逆） |
| `/api/personas/[id]/corpus` | `POST` | 导入原始语料并调用 LLM 提炼候选风格与记忆 |
| `/api/personas/[id]/memories` | `GET`, `POST` | 查询记忆（支持关键词搜索）/ 批量确认入库记忆 |
| `/api/personas/[id]/rules` | `GET`, `POST`, `DELETE` | 管理自定义禁忌规则（拦截删除 `is_system=1` 规则） |
| `/api/personas/[id]/generate` | `POST` | 手动触发一次动态起草（用于预览体验或即时测试） |
| `/api/drafts` | `GET` | 查询草稿箱与审核审计记录 |
| `/api/drafts/[id]/decision` | `POST` | 提交审核决定（`approve` / `edit_approve` / `reject` / `retry`） |
| `/api/adapters` | `GET`, `PATCH` | 查看已注册适配器及修改平台账号覆写模式/启停 |
| `/api/sandbox/timeline` | `GET`, `POST` | 读取沙盒时间线 / 发表模拟亲友评论 |
| `/api/worker/tick` | `POST` | 手动推进一次完整节律与评论轮询周期 |

---

## 九、大模型接入、容错与测试策略

### 9.1 模型配置（`.env` 驱动）
- `ECHO_LLM_PROVIDER`：`openai_compatible`（默认）\| `mock`（零 Key 本地测试与自动化测试）。
- `ECHO_LLM_BASE_URL`、`ECHO_LLM_API_KEY`、`ECHO_LLM_MODEL`：兼容 Gemini OpenAI 端点、DeepSeek、OpenAI 及本地 Ollama。
- 若未配置 `ECHO_LLM_API_KEY`，系统自动回退到可确定运行的 `MockLLMProvider` 并在页面顶部显示提示横幅（保证克隆后无需任何外部密钥即可完整跑通建档、起草、护栏拦截、审核与沙盒对话闭环）。

### 9.2 并发、幂等与容错
- Web 进程与 `worker` 进程共用同一 SQLite 文件，依赖 `WAL` 模式 + `busy_timeout = 5000` 避免读写锁冲突。
- 每次平台发布前做幂等保护；第三方 API 或模型请求超时（单次请求上限 30 秒）不破坏草稿记录，失败草稿转为 `publish_failed` 并可手动重试。

### 9.3 验证与测试体系（Vitest）
1. **护栏红线测试（`guardrails.test.ts`）**：验证借钱/转账/隐私/现实承诺等规则必被拦截，系统硬规则不可被删除，封存后 `sealed` 拒绝任何起草与发布。
2. **状态机与校准测试（`pipeline.test.ts`）**：验证 `review` 模式进草稿箱、`auto` 模式直发、`edit_approve` 自动生成 `style_calibrations`、失败转 `publish_failed`。
3. **记忆检索与节律测试（`memory-rhythm.test.ts`）**：验证未确认记忆不被召回、FTS5 与纪念日加权命中、活跃时段与冷却限制生效。
4. **适配器契约测试（`sandbox-adapter.test.ts`）**：验证 `SandboxAdapter` 发帖、游标增量拉取访客评论与回复闭环。
5. **构建与端到端冒烟验证**：`npm run test`、`npm run typecheck`、`npm run build` 全部通过。
