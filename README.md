# dsh-connection-manager

[![test](https://github.com/chendaxian78/dsh-connection-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/chendaxian78/dsh-connection-manager/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

DSH（DeepSeek Harness）的**连接管理台**：插件、技能、MCP 服务器与智能体收在同一个页面里。页面先分**用户**与**系统**两层，每层再按类型切子页；两类对象不会出现在同一张清单里。

装完在**左侧栏**多出一个入口：**连接管理**，位置在「插件」与「自动化任务」之间。官方 Plugins 页仍保留同名页签，从任意一边进入都是同一份清单。

![左侧栏入口与用户插件列表](docs/screenshots/sidebar-entry.png)

| 用户插件 | 系统内置插件 | 用户技能 |
|---|---|---|
| ![用户插件](docs/screenshots/user-grid.png) | ![系统内置插件](docs/screenshots/system-grid.png) | ![用户技能](docs/screenshots/user-skills-grid.png) |

截图来自 1440 px 宽、中文界面；0.2.2-rc.5、0.3.0-rc.2 与 0.3.0-rc.4 的布局一致。当前所在层与子页记在 `localStorage`，下次打开还在原处；切换作用域时若同一类型存在，就停在那个类型上，方便对照。

## 跨类型搜索

页面顶部一个搜索框，跨越用户与系统两层、四类对象：

- 说类型就跳转：输入「技能」「内置」「MCP」「智能体」「能力面」，第一行直接给出跳转入口。
- 说名字就定位：输入 `market`，命中 `dsh-market-autogroup`，点进去自动切到用户插件并把关键词填进该页搜索框。
- 说一句话也行：「系统自带的插件」会先给「系统内置插件」，再给「用户插件」。

索引只含名称与包自带简介，最多 12 条；不读文件、不装东西。中文简介仍由客户端词典渲染，因此内置包的英文简介不参与搜索。

![跨类型搜索：说类型就跳转](docs/screenshots/search-sections.png)

## 两层，四个类型

| 层 | 子页 | 管什么 |
|---|---|---|
| 用户 | 插件 | 通过 `dsh plugin add` 装进 profile 的包 |
| 用户 | 技能 | 用户根与项目根的 `SKILL.md` |
| 用户 | MCP | 用户 Settings 补丁里配置的服务器 |
| 用户 | 智能体 | 自己声明、带名字的 Agent 预设 |
| 系统 | 内置插件 | 构成 DSH 本身的官方 bundle（0.3.0 为 29 个，核心锁定、可选可停用） |
| 系统 | 技能 | 安装自带的虚拟技能 / 包内技能，只读 |
| 系统 | MCP | 安装自带或插件注册的服务器，只读，只能测连通 |
| 系统 | 智能体 | 安装自带的 standard / ptc / minimal / cordis |
| 系统 | 能力面 | 每一行注册了什么：工具、命令、提示词段、路由、UI 槽位 |

层级由数据来源判定，不靠用户手选：

| 类型 | 判为「用户」 | 判为「系统」 |
|---|---|---|
| 插件 | `bundle.installed === true` | `bundle.installed !== true` |
| 技能 | 路径在四个技能根内，且不在 `node_modules` | `source: bundled`、虚拟 provider、包内路径 |
| MCP | 键只出现在 Settings 的 `user.servers` | 键出现在 `base.servers`，或运行期由插件 `register()` |
| 智能体 | 预设发布了自己的 `name` | 四个 shipped id 且没有发布 `name` |

## 动作按层收紧

| 类型 | 用户层 | 系统层 |
|---|---|---|
| 插件 | 搜同款、更新、卸载、启停 | 只有启停；每次确认，核心 bundle 手打包名，改前快照 |
| 技能 | 启用 / 停用 | 无动作，标「内置 · 只读」 |
| MCP | 启停、重启、测试、删除 | 只有测试 |
| 智能体 | 设为默认、详情 | 设为默认、详情；预设本身与行组成只读 |

每张卡只有图标、名字、一句话说明和动作；列表视图约 53 px，长名与长简介单行省略。

顶部有「列表 / 网格」切换，**默认网格**；选择记在 `localStorage`（`dsh-plugin-console:layout:v2`），重启 DSH 后仍保持。网格视图按 `minmax(310px, 1fr)` 自适应 2–3 列：图标与名称在左上，启用胶囊开关在右上角，简介最多两行，动作统一落到底部并按「搜同款 → 更新 → 卸载」排列；内置插件一屏能扫到 9–12 个。

## 中文简介与图标

- **简介顺序**：市场目录的中文简介 → 包内 `descriptionZh` → 种子词典 / profile 覆盖 → 内置中文词典 → 包自带中文简介。**卡片只显示中文**：英文原文不再当简介用，只保留在悬浮提示里；实在没有中文时显示「暂无中文简介」。
- **种子词典**：`lib/zh-seed.js` 内置常见市场插件（dshmarket、better-sidebar、context、cost-meter、pet、prompt-forge-plus 等）的中文简介，市场目录那 22 MB 还没下载完也能立刻显示中文。
- **profile 覆盖**：在 `<profile>/.plugin-console/zh.json` 写 `{"名称": "中文简介"}`，插件与 MCP 都能覆盖，优先于种子词典，改完刷新即生效，不用重启。
- **更新**：更新按钮常驻——npm 最新版更高时按钮显示绿色文字「可更新」并带绿色「可更新 x.y.z」标；没有新版时为置灰不可点的「更新」。点击先确认版本与快照，确认后按钮变为「更新中…」。
- **启停**：插件、内置、技能、MCP 统一用胶囊开关，固定在卡片右上角（列表视图在最右端）。
- **页面缓存**：重开「连接管理」时先用上次的数据渲染，再在后台静默刷新；访问过的子页会恢复，同一份 `/connections/overview` 只发一次请求。刷新失败保留旧内容，不清空页面。
- **MCP 卡片**：同样只显示中文简介。常见服务按命令指纹识别；识别不了就写「本机 MCP 服务」「远程 MCP 服务」「由插件注册的 MCP 服务」。启动命令、URL 与路径不再上卡片。
- **图标顺序**：市场目录 `icon` → 包内 `icon` → 字母/首字兜底。市场图标只在非「同名包」时借用；本地 tgz / link 安装不会显示别人的图标。图标地址限定 `http(s)` 或 `data:image/*`，加载失败自动退回字母块。

## 写操作落到哪

- **插件**：官方 `PluginManager` 的 `setBundleEnabled` / `removeBundle` / `updateBundle` / `listVersions`，与官方页共用 profile 锁、原子写与回滚。内置 bundle 的启停要 `scope:"built-in"` + `acknowledge:true`，核心还要 `typed` 等于包名；卸载、更新、行级开关对内置一律 `403`。
- **技能**：DSH 没有 per-skill 开关。停用 = 把目录或 `.md` 移到 `<profile>/.plugin-console/skills/<source>-<name>/`，并在 `.plugin-console/skills.json` 记原路径；启用按记录移回。frontmatter 与正文不改，重启后仍有效。跨文件系统先复制再删除。
- **MCP**：启停与删除用 `settings.mutate("mcp-manager", …)`，保留注释与 revision 检查；重启、测试走 `mcpManager.restart` / `probe`。测试只连接、列工具、关闭，不替换运行中的实例。卡片只呈现中文简介，命令与路径留在数据层。
- **智能体**：`settings.mutate("agent-preset-registry", selectedDefault)`，下一个新会话生效；行组成只读。

## 怎么分出来

- 技能根固定四个：项目 `.dsh/skills`、`.agents/skills`，用户 `~/.dsh/skills`、`~/.agents/skills`；目录包 `<name>/SKILL.md`，平铺包 `<name>.md`。注册表里没有文件的虚拟技能归系统。
- MCP 读 `settings.describe({redactSecrets:true})`：`value` 是合并后的值，`base` 是安装默认，`user` 是用户补丁；按名字是否落在 `base.servers` 判断归属。同名被用户覆盖的服务器仍留在系统层，卡片标「已被用户覆盖」。
- 智能体读 `agentPresets.list()`：shipped 预设不发布 `name`，自己命名的声明归用户；行数来自 `pluginInventory.list()`。
- 系统插件数直接取 `listBundles()` 里 `installed !== true` 的条目，与用户插件互斥。

## 与 DSH 市场目录对齐

卡片上的标题、简介、分类、星标与「市场页」链接来自 DSH 市场目录，兼容社区目录 `awesome-dsh-plugin/plugins.json` 与 format-1 索引。连接键 npm 名优先，git 仓库分组兜底；本地 tgz / link 安装遇同名条目只借中文简介、不借图标与星标。

目录只装饰、不决策：加载失败退回包自带简介；首次约 22 MB，归一化后存进 profile 的 `.plugin-console/catalog-index.json`（约 6.9 MB），24 小时内复用。搜同款先按市场分类 + 下载量，目录不可用退回 npm registry，最多 8 条，不安装任何东西。

## 安装

当前版本 `0.7.10`，已在 **DSH 0.3.0-rc.4**、**0.3.0-rc.2** 与 **0.2.2-rc.5** 上实测。

DSH 0.3.0 起 Web 界面是独立 profile（`web`），插件装进这个 profile。可以直接用 Release 地址安装（无需先下载）：

```bash
npx -y @deepseek-ai/dsh@0.3.0-rc.4 plugin --profile web add https://github.com/chendaxian78/dsh-connection-manager/releases/download/v0.7.10/dsh-connection-manager-0.7.10.tgz
npx -y @deepseek-ai/dsh@0.3.0-rc.4 web --port 3099 --no-open
```

或者下载 `dsh-connection-manager-0.7.10.tgz` 后本地安装：

```bash
npx -y @deepseek-ai/dsh@0.3.0-rc.4 plugin --profile web add ./dsh-connection-manager-0.7.10.tgz
npx -y @deepseek-ai/dsh@0.3.0-rc.4 web --port 3099 --no-open
```

> 0.3.0 的自定义 profile 默认只有 `@deepseek-ai/dsh-base`，没有 Web 服务。若把插件装进自定义 profile，必须在它的 `package.json` → `dsh.profile.bundles` 里同时保留 `@deepseek-ai/dsh-web-app`，否则插件会停在 `pending (waiting for service: webServer)`，页面不会出现入口。

DSH 0.2.2 及更早版本：

```bash
npx -y @deepseek-ai/dsh@0.2.2-rc.5 plugin --profile <profile> add ./dsh-connection-manager-0.7.10.tgz
npx -y @deepseek-ai/dsh@0.2.2-rc.5 --profile <profile> --port 3099 --no-open
```

也可以从源码打包：

```bash
git clone https://github.com/chendaxian78/dsh-connection-manager.git
cd dsh-connection-manager
npm pack
```

要求 Node ≥ 24.9（DSH 0.3.0 自身要求 `^24.22.3 || >=26.13.1`）。行 id 固定 `plugin-console`：**不要**改成 `plugin-manager`，官方 `dsh-base` 已占该 id，重复会让 profile 起不来。

旧包名 `dsh-plugin-console` 与 npm 上他人项目重名，从 0.6.0 起改为 `dsh-connection-manager`；升级时先移除旧包，再把 profile `dsh.profile.bundles` 里的旧名替换成新名。

## 版本兼容

| DSH 客户端 | 状态 | 说明 |
|---|---|---|
| `0.3.0-rc.4` | ✅ 已验证 | 与 rc.2 同一套校验全部通过；系统内置 29 bundle 均为 0.3.0-rc.4 |
| `0.3.0-rc.2` | ✅ 已验证 | 安装校验、侧栏入口、两层四类子页、插件启停/更新/卸载、技能往返、MCP 删除/识别、系统内置 29 bundle |
| `0.2.2-rc.5` | ✅ 已验证 | 原有支持面不变 |
| `< 0.2.2-rc.5` | 未验证 | 可能缺少 `sidebar.panellist` 槽位或 PluginManager 方法 |

0.3.0 的 profile 组合方式变化：`dsh.profile.bundles` 按顺序叠加补丁，Web 能力来自 `@deepseek-ai/dsh-web-app`。连接管理台本身仍是 `dsh.bundle.patch`，安装时新版 CLI 会解析 `cordis.patch.yml` 并校验包结构；本包的补丁为无 BOM 的标准 YAML，已通过该校验。

## 实测（0.3.0-rc.2 / Node 24.23.0 / 1440×1024 / zh-CN）

| 项目 | 结果 |
|---|---|
| 安装 | `dsh plugin --profile <web-profile> add` 通过 0.3.0 的包校验，loader 行正常激活，无 `duplicate loader entry id` |
| 两层计数 | 用户 2 插件 / 1 技能 / 2 MCP / 1 智能体；系统 29 插件 / 3 技能 / 0 MCP / 4 智能体 |
| 系统插件 | 29 个 bundle（0.3.0 新增 cua-mcp 等）；核心锁定、可选可停用，简介中文 |
| 插件更新 | `dsh-better-sidebar 0.35.0 → 0.35.1`：绿标「可更新 0.35.1」→ 确认 → 更新中 → 完成，绿色结果条可见 |
| 插件启停 | `setBundleEnabled` 停用/恢复成功，profile 清单同步 |
| 插件卸载 | `removeBundle` 成功，卡从清单消失，profile `package.json` 同步移除 |
| 技能往返 | `demo-notes` 停用 → 停放目录 → 启用回原位，内容不变 |
| MCP | `fs-notes`、`team-wiki` 识别为中文简介；删除 `team-wiki` 后 `cordis.patch.yml` 同步清理 |
| 单测 | 40/40 |

## 历史实测（0.2.2-rc.5）

| 项目 | 结果 |
|---|---|
| 两层计数 | 用户 2 插件 / 2 技能 / 2 MCP / 0 智能体；系统 24 插件 / 4 技能 / 0 MCP / 4 智能体 |
| 系统技能 | 4 个 `office` 虚拟技能，0 个动作按钮，全部「内置 · 只读」；简介为中文 |
| 系统插件 | 24 卡（8 核心 / 16 可选）；简介全部中文，字母图标兜底；核心确认门仍要求手打包名 |
| 技能往返 | `demo-notes` 停用 → 卡变「已停用」→ 启用原位恢复，内容不变 |
| MCP 往返 | `fs-notes` 启用（连接中）→ 停用（已停用）；启停、重启、删除只在用户层，系统层只留测试 |
| 智能体 | `standard → minimal → standard` 默认切换成功并还原 |
| 作用域记忆 | 切到系统后刷新，仍停在系统；`localStorage` 记录 `system / builtin` |
| 单测 | 39/39 |

## 已知局限

- 技能停用是移动目录，不是官方 API；同名技能跨两个根只记一条停放记录，恢复回原路径。
- MCP 不提供新增服务器表单，新增仍走官方 Settings 的 MCP 页。
- 智能体预设的行组成只读；「设为默认」不影响正在运行的会话。
- 系统 MCP 当前来自安装默认与插件注册；默认 DSH 安装里可能为空，页面会明确写「没有系统提供的 MCP 服务器」。
- 内置插件的行级开关不开放（bundle 级开放且带确认）；要关某一行，直接编辑 `cordis.patch.yml`。
- 0.6.0 已改名 `dsh-connection-manager`；旧名 `dsh-plugin-console` 仍被他人占用，不要用旧名安装。

## 开发

```bash
npm test    # node --test；40 个用例
```

`lib/index.js` 扫描与能力面路由，`lib/manage.js` 插件管理读模型与快照，`lib/connections.js` 技能 / MCP / 智能体清单、归属判定与写入口，`lib/client.js` 两层 UI、侧栏入口与搜索面板，`lib/search.js` 名称索引与类型跳转。无构建步骤。

## 贡献

见 [CONTRIBUTING.md](CONTRIBUTING.md)。提交前跑 `npm test`；UI 改动请附列表和网格两张截图。

## License

MIT © 2026 dsh-connection-manager contributors
