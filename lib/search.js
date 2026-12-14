/**
 * dsh-connection-manager — cross-type search.
 *
 * One query box has to answer two very different questions: "where do I go to
 * manage skills" and "which item is called market-something". The first is a
 * section jump, the second is a name hit, so both are returned side by side.
 * The index is names only: descriptions live in the client's Chinese
 * dictionaries and never reach the host, so they are not searched here.
 */

import { listAgents, listMcp, listSkills } from "./connections.js";

const CACHE_TTL_MS = 10_000;

/** Section shortcuts: words a user says when they cannot name an object. */
const SECTIONS = [
  {
    id: "user/plugins",
    label: "用户插件",
    target: { scope: "user", view: "installed" },
    keys: ["插件", "plugin", "已装", "装的", "自己装"],
  },
  {
    id: "system/builtin",
    label: "系统内置插件",
    target: { scope: "system", view: "builtin" },
    keys: ["内置", "系统插件", "系统", "自带", "builtin", "官方"],
  },
  {
    id: "skills",
    label: "技能",
    target: { scope: "user", view: "skills" },
    keys: ["技能", "skill", "技能库"],
  },
  {
    id: "mcp",
    label: "MCP 服务器",
    target: { scope: "user", view: "mcp" },
    keys: ["mcp", "服务器", "server", "连接器"],
  },
  {
    id: "agents",
    label: "智能体",
    target: { scope: "user", view: "agents" },
    keys: ["智能体", "agent", "预设", "preset"],
  },
  {
    id: "surfaces",
    label: "能力面",
    target: { scope: "system", view: "surfaces" },
    keys: ["能力面", "能力", "surface", "行", "工具注册"],
  },
];

function normalize(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[，。！？、；：""''（）【】]/g, " ")
    .replace(/[@/_.-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Rank one index entry against a query.
 * @returns {number} 0 when it does not match, higher is better.
 */
export function scoreName(query, entry) {
  const needle = normalize(query);
  if (!needle) return 0;
  const name = normalize(entry?.name);
  const description = normalize(entry?.description);
  if (!name) return 0;
  if (name === needle) return 100;
  if (name.startsWith(needle)) return 92;
  const at = name.indexOf(needle);
  if (at > 0) return 86 - Math.min(at, 12);
  if (description && description.includes(needle) && needle.length >= 3) return 62;
  const words = needle.split(" ").filter((word) => word.length >= 2);
  if (words.length > 1 && words.every((word) => name.includes(word) || description.includes(word))) return 58;
  if (words.length === 1 && words[0] !== needle && name.includes(words[0])) return 54;
  return 0;
}

/** Which sections the query names, best first. */
export function matchSections(query) {
  const needle = normalize(query);
  if (!needle) return [];
  return SECTIONS.map((section, order) => {
    let score = 0;
    for (const key of section.keys) {
      const word = normalize(key);
      if (!word) continue;
      if (needle === word) score += 100;
      else if (needle.includes(word)) score += 50 + word.length * 4;
      else if (word.includes(needle) && needle.length >= 2) score += 40;
    }
    return { section, score: Math.min(score, 100), order };
  })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map(({ section }) => ({
      id: section.id,
      label: section.label,
      target: section.target,
    }));
}

/** Search one already-built index. Pure: no ctx, no I/O. */
export function searchIndex(index, query, limit = 12) {
  const items = [];
  for (const entry of index ?? []) {
    const score = scoreName(query, entry);
    if (score <= 0) continue;
    items.push({ ...entry, score });
  }
  items.sort((a, b) => b.score - a.score || String(a.name).localeCompare(String(b.name)));
  return {
    query: String(query ?? ""),
    sections: matchSections(query),
    items: items.slice(0, limit).map(({ score, ...entry }) => entry),
    total: items.length,
  };
}

/**
 * Build (and briefly cache) the name index for one host context.
 * @param ctx Plugin context with pluginManager / skills / mcp manager.
 * @returns {Promise<Array<object>>} Flat entries carrying type, scope and id.
 */
export async function buildIndex(ctx) {
  const cache = (ctx.__connectionIndex ??= { at: 0, value: null });
  if (cache.value && Date.now() - cache.at < CACHE_TTL_MS) return cache.value;

  const settle = (task) => Promise.resolve(task).catch(() => []);
  const [bundles, skills, mcp, agents] = await Promise.all([
    settle(ctx.pluginManager?.listBundles?.() ?? []),
    settle(listSkills(ctx)),
    settle(listMcp(ctx)),
    settle(listAgents(ctx)),
  ]);

  const entries = [];
  for (const bundle of bundles ?? []) {
    const installed = bundle.installed === true;
    entries.push({
      type: installed ? "plugins" : "builtin",
      scope: installed ? "user" : "system",
      id: bundle.name,
      name: bundle.name,
      enabled: Boolean(bundle.enabled),
      description: bundle.description ?? null,
    });
  }
  for (const skill of skills ?? []) {
    entries.push({
      type: "skills",
      scope: skill.scope,
      id: skill.name,
      name: skill.name,
      enabled: skill.enabled !== false,
      description: skill.description ?? null,
    });
  }
  for (const server of mcp ?? []) {
    entries.push({
      type: "mcp",
      scope: server.scope,
      id: server.name,
      name: server.name,
      enabled: server.enabled !== false,
      description: server.description ?? null,
    });
  }
  for (const agent of agents ?? []) {
    entries.push({
      type: "agents",
      scope: agent.scope,
      id: agent.id,
      name: agent.name ?? agent.id,
      enabled: agent.default === true,
      description: agent.description ?? null,
    });
  }

  cache.at = Date.now();
  cache.value = entries;
  return entries;
}

export { SECTIONS };