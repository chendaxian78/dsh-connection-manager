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