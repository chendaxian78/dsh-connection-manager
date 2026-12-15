/**
 * dsh-connection-manager — Chinese description seeds.
 *
 * The catalog is the primary source of Chinese copy, but it arrives as a 22 MB
 * download and some packages never make it in. These entries cover the common
 * market plugins so a fresh profile reads Chinese immediately, before the
 * catalog lands. Users can override or extend them in
 * `<profile>/.plugin-console/zh.json` (a flat name → description map).
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Short, hand-written Chinese summaries keyed by npm package name. */
export const ZH_SEED = {
  "dshmarket": "在设置页内浏览、搜索并安装社区插件，支持分类筛选、一键更新与停用。",
  "dsh-better-sidebar": "侧边栏完整工作台：文件渲染编辑、终端、Git 与子代理，支持第三方插件注册新 Tab。",
  "dsh-context": "上下文洞察：透视上下文组成与演进，跨会话查看 token 与费用，以及多 Agent 协作。",
  "dsh-cost-meter": "会话与当日 API 费用统计、预算进度、官方余额与历史看板，支持峰谷计价。",
  "dsh-pet": "DSH 桌宠：浏览器浮层或透明置顶窗口，多套透明动画与互动。",
  "dsh-prompt-forge-plus": "提示词增强：把一句话草稿补成完整需求，再交给模型。",
  "dsh-connection-manager": "DSH 连接管理台：左栏独立入口，按用户 / 系统两层管理插件、技能、MCP 与智能体。",
  "dsh-market-autogroup": "启动时把已安装插件自动归入 dsh-market 分组。",
};

/**
 * Read the profile-level override map.
 * @param profile Profile context, or null when hosting without one.
 * @returns {Record<string, string>} Name → Chinese description; empty on error.
 */
export function readZhOverrides(profile) {
  const dir = profile?.dir;
  if (typeof dir !== "string" || !dir) return {};
  const file = join(dir, ".plugin-console", "zh.json");
  if (!existsSync(file)) return {};
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    const out = {};
    for (const [name, text] of Object.entries(parsed ?? {})) {
      if (typeof text === "string" && text.trim()) out[String(name)] = text.trim();
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Merge seeds with profile overrides; overrides win.
 * @param profile Profile context, or null.
 * @returns {Record<string, string>} Name → Chinese description.
 */
export function zhDictionary(profile) {
  return { ...ZH_SEED, ...readZhOverrides(profile) };
}
/** Command fingerprints → Chinese summary for well-known MCP servers. */
const MCP_HINTS = [
  [/server-filesystem|mcp-filesystem|\bfilesystem\b/, "本地文件读写：浏览、读取、写入并检索文件。"],
  [/server-github|mcp-github|\bgithub\b/, "GitHub 集成：检索仓库、Issue、PR 与代码内容。"],
  [/server-fetch|mcp-fetch|\bfetch\b/, "网页抓取：读取网页并转成适合模型阅读的正文。"],
  [/server-memory|mcp-memory|\bmemory\b/, "长期记忆：以知识图谱保存并检索实体与关系。"],
  [/server-time|mcp-time|\btime\b/, "时间工具：查询当前时间与时区换算。"],
  [/server-git\b|mcp-git\b|\bgit\b/, "Git 操作：查看状态、差异与提交历史。"],
  [/\bsqlite\b/, "SQLite 数据库：执行查询、查看表结构。"],
  [/\bpostgres\b/, "PostgreSQL 数据库：执行查询、查看表结构。"],
  [/\bslack\b/, "Slack 集成：读取频道与发送消息。"],
  [/\bnotion\b/, "Notion 集成：读写页面与数据库。"],
  [/playwright|puppeteer|\bbrowser\b/, "浏览器自动化：打开页面、点击操作与截图。"],
  [/brave-search|\bbrave\b/, "网页搜索：调用 Brave 搜索返回结果。"],
  [/sequential-thinking/, "分步推理：把复杂问题拆成可回退的思考步骤。"],
];

/**
 * Chinese summary for an MCP server, inferred from its command line.
 * @param {string} name Server name.
 * @param {string|null} command Launch command.
 * @param {string[]} args Launch arguments.
 * @returns {string|null} Chinese summary, or null when nothing matches.
 */
export function mcpHint(name, command, args = []) {
  const haystack = `${name ?? ""} ${command ?? ""} ${Array.isArray(args) ? args.join(" ") : ""}`.toLowerCase();
  if (!haystack.trim()) return null;
  for (const [pattern, text] of MCP_HINTS) {
    if (pattern.test(haystack)) return text;
  }
  return null;
}

/**
 * Chinese summary for an MCP server whose command line matched no fingerprint.
 * Keeps every card Chinese even when the server is unknown, and stays aligned
 * with the client-side fallback so the API and the UI never disagree.
 * @param {string|null} transport `stdio`, `streamable-http`, `sse`, or null.
 * @returns {string} Chinese summary.
 */
export function mcpFallback(transport) {
  if (transport === "streamable-http" || transport === "http" || transport === "sse") {
    return "远程 MCP 服务：通过 HTTP 接入。";
  }
  if (transport === "stdio") return "本机 MCP 服务：由 DSH 启动的本地进程。";
  return "由插件注册的 MCP 服务。";
}
