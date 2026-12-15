/**
 * dsh-connection-manager — connection inventory.
 *
 * One umbrella over every extension DSH loads: profile plugins (elsewhere in
 * this package), filesystem skills, MCP servers and Agent presets. This module
 * only reads; every write is delegated to the owner of the state — the loader's
 * settings surface for MCP and presets, and a reversible move for skills,
 * because DSH has no per-skill switch.
 */

import { createRequire } from "node:module";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve as resolvePath } from "node:path";
import { buildIndex, searchIndex } from "./search.js";
import { mcpFallback, mcpHint, zhDictionary } from "./zh-seed.js";

const CONNECTIONS_PREFIX = "/connections";
const DISABLED_DIR = ".plugin-console/skills";
const DISABLED_RECORD = ".plugin-console/skills.json";

function profileOf(ctx) {
  const profile = ctx.get?.("profileContext") ?? ctx.pluginManager?.profile ?? null;
  return profile && typeof profile.dir === "string" ? profile : null;
}

function safeGet(ctx, key) {
  try {
    return ctx.get(key);
  } catch {
    return null;
  }
}

function stripQuotes(value) {
  const text = String(value ?? "").trim();
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    return text.slice(1, -1);
  }
  return text;
}

/**
 * Parse the small YAML frontmatter skills use: name, description (inline or a
 * folded block), when_to_use / whenToUse. No general YAML engine here: a skill
 * body is trusted local content, but the header is only two or three lines.
 * @param text File content.
 * @returns Parsed fields, or null when there is no frontmatter.
 */
export function parseFrontmatter(text) {
  const normalized = String(text ?? "").replace(/^\uFEFF/, "");
  if (!normalized.startsWith("---")) return null;
  const end = normalized.indexOf("\n---", 3);
  if (end < 0) return null;
  const head = normalized.slice(3, end).split(/\r?\n/);
  const fields = {};
  let pendingKey = null;
  for (const line of head) {
    if (!line.trim()) continue;
    const match = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (match) {
      const key = match[1].toLowerCase();
      const value = match[2].trim();
      if (["|", ">", "|-", ">-", "|+", ">+"].includes(value)) {
        pendingKey = key;
        fields[key] = "";
      } else {
        pendingKey = null;
        fields[key] = stripQuotes(value);
      }
      continue;
    }
    if (pendingKey) fields[pendingKey] = `${fields[pendingKey] ? `${fields[pendingKey]} ` : ""}${line.trim()}`.trim();
  }
  return fields;
}

function projectRoot(cwd) {
  let current = resolvePath(cwd);
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(join(current, ".git")) || existsSync(join(current, "package.json"))) return current;
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return resolvePath(cwd);
}

function skillRoots(ctx) {
  const home = process.env.HOME || process.env.USERPROFILE || homedir();
  const dshHome = process.env.DSH_HOME || join(home, ".dsh");
  const agentsHome = process.env.DSH_AGENTS_HOME || join(home, ".agents");
  const cwd = projectRoot(process.cwd());
  return [
    { path: join(cwd, ".dsh", "skills"), source: "project-dsh" },
    { path: join(cwd, ".agents", "skills"), source: "project-agents" },
    { path: join(dshHome, "skills"), source: "user-dsh" },
    { path: join(agentsHome, "skills"), source: "user-agents" },
  ];
}

function readSkill(file, source) {
  try {
    const text = readFileSync(file, "utf8");
    const meta = parseFrontmatter(text) ?? {};
    const name = String(meta.name || (basename(file) === "SKILL.md" ? basename(dirname(file)) : basename(file, ".md"))).trim();
    if (!name) return null;
    return {
      name,
      description: String(meta.description || "").trim(),
      whenToUse: String(meta.when_to_use || meta.whenToUse || "").trim() || null,
      icon: String(meta.icon || "").trim() || null,
      source,
      path: file,
      directory: basename(file) === "SKILL.md" ? dirname(file) : dirname(file),
      flat: basename(file) !== "SKILL.md",
    };
  } catch {
    return null;
  }
}

/**
 * Scan a skill root: directory bundles (`<name>/SKILL.md`) and flat files.
 * @param root Root path and source tag.
 * @returns Skill records, empty when the root is absent.
 */
function scanSkillRoot(root) {
  if (!existsSync(root.path)) return [];
  const items = [];
  for (const entry of readdirSync(root.path, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    if (entry.isDirectory()) {
      const file = join(root.path, entry.name, "SKILL.md");
      if (existsSync(file)) {
        const skill = readSkill(file, root.source);
        if (skill) items.push(skill);
      }
      continue;
    }
    if (entry.isFile() && entry.name.endsWith(".md")) {
      const skill = readSkill(join(root.path, entry.name), root.source);
      if (skill) items.push(skill);
    }
  }
  return items;
}

function recordsOf(profile) {
  if (!profile) return {};
  try {
    return JSON.parse(readFileSync(join(profile.dir, DISABLED_RECORD), "utf8"));
  } catch {
    return {};
  }
}

function writeRecords(profile, records) {
  mkdirSync(join(profile.dir, ".plugin-console"), { recursive: true });
  writeFileSync(join(profile.dir, DISABLED_RECORD), `${JSON.stringify(records, null, 2)}\n`, "utf8");
}

/**
 * Whether a skill is user-owned or ships with the installation. Bundled
 * registry rows and anything resolved from a package tree are system; a
 * filesystem row under a user or project root is the user's.
 * @param source Registry source tag or root tag.
 * @param path Skill file path, when known.
 * @param reason Extra marker such as `virtual` or `parked`.
 * @returns `user` or `system`.
 */
function skillScope(source, path, reason) {
  if (reason === "virtual") return "system";
  if (String(source ?? "").startsWith("bundled")) return "system";
  if (/[\\/]node_modules[\\/]/.test(String(path ?? ""))) return "system";
  return "user";
}

/**
 * Every skill a profile could load, joined with the registry view and with
 * skills this console has parked. Registry entries without a path are virtual
 * (bundled services such as office) and stay read-only.
 * @param ctx Plugin context.
 * @returns Skill items with a manageable flag.
 */
export async function listSkills(ctx) {
  const profile = profileOf(ctx);
  const records = recordsOf(profile);
  const scanned = new Map();
  for (const root of skillRoots(ctx)) {
    for (const skill of scanSkillRoot(root)) scanned.set(skill.name, skill);
  }

  let registered = [];
  const skills = safeGet(ctx, "skills");
  try {
    registered = (await skills?.list?.({ cwd: process.cwd() })) ?? [];
  } catch {
    registered = [];
  }

  const items = new Map();
  for (const entry of registered) {
    const local = scanned.get(entry.name);
    items.set(entry.name, {
      kind: "skill",
      name: entry.name,
      description: entry.description ?? local?.description ?? "",
      whenToUse: entry.whenToUse ?? local?.whenToUse ?? null,
      icon: entry.icon ?? local?.icon ?? null,
      source: entry.source ?? local?.source ?? "bundled",
      provider: entry.provider ?? "registry",
      invocable: entry.invocation
        ? Boolean(entry.invocation.modelInvocable || entry.invocation.userInvocable)
        : true,
      path: entry.path ?? local?.path ?? null,
      directory: local?.directory ?? null,
      flat: local?.flat ?? false,
      enabled: true,
      manageable: Boolean(local) && !String(entry.source ?? local.source).startsWith("bundled"),
      scope: skillScope(entry.source ?? local?.source, entry.path ?? local?.path, local ? null : "virtual"),
      reason: local ? null : "virtual",
    });
  }
  for (const [name, local] of scanned) {
    if (items.has(name)) continue;
    const parked = records[name];
    items.set(name, {
      kind: "skill",
      name,
      description: local.description,
      whenToUse: local.whenToUse,
      icon: local.icon ?? null,
      source: local.source,
      provider: "filesystem",
      invocable: true,
      path: local.path,
      directory: local.directory,
      flat: local.flat,
      enabled: !parked,
      manageable: !String(local.source).startsWith("bundled"),
      scope: skillScope(local.source, local.path, parked ? "parked" : null),
      reason: parked ? "parked" : null,
    });
  }
  for (const [name, record] of Object.entries(records)) {
    if (items.has(name)) continue;
    items.set(name, {
      kind: "skill",
      name,
      description: record.description ?? "",
      whenToUse: null,
      icon: null,
      source: record.source ?? "user-dsh",
      provider: "filesystem",
      invocable: true,
      path: record.from ?? null,
      directory: null,
      flat: false,
      enabled: false,
      manageable: true,
      scope: skillScope(record.source, record.from, "parked"),
      reason: "parked",
    });
  }
  const list = [...items.values()].sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.name.localeCompare(b.name));
  return list;
}

/** Rename across filesystems, falling back to copy-and-remove. */
function movePath(from, to) {
  try {
    renameSync(from, to);
  } catch (error) {
    if (error?.code !== "EXDEV") throw error;
    cpSync(from, to, { recursive: true, errorOnExist: true });
    rmSync(from, { recursive: true, force: true });
  }
}

export function skillRootOfPath(path) {
  if (!path) return null;
  const resolved = resolvePath(path);
  for (const root of skillRoots({})) {
    const rel = relative(resolvePath(root.path), resolved);
    if (!rel.startsWith("..") && rel) return root.source;
  }
  return null;
}

/**
 * Disable or restore one filesystem skill. DSH has no per-skill switch, so the
 * skill leaves its root and lands in the profile's parked directory; enabling
 * moves it back. Both sides are recorded, so a restart cannot lose the mapping.
 * @param ctx Plugin context.
 * @param input `{name, enabled, acknowledge}`.
 * @returns Action result with the skill's new state.
 */
export async function toggleSkill(ctx, input) {
  const profile = profileOf(ctx);
  if (!profile) throw new Error("no profile: skill moves need a profile directory");
  const name = String(input.name ?? "").trim();
  if (!name) throw new Error("missing skill name");
  const list = await listSkills(ctx);
  const skill = list.find((item) => item.name === name);
  if (!skill) throw new Error(`unknown skill: ${name}`);
  if (!skill.manageable) throw new Error("built-in or virtual skills are read-only");

  const records = recordsOf(profile);
  const target = String(input.enabled) === "true" || input.enabled === true;

  if (!target) {
    if (!input?.acknowledge) throw new Error("missing acknowledgement");
    if (!skill.path || !existsSync(skill.path)) throw new Error("skill files are already gone");
    const dir = join(profile.dir, DISABLED_DIR, `${skill.source}-${name.replace(/[^A-Za-z0-9_.-]/g, "_")}`);
    mkdirSync(dirname(dir), { recursive: true });
    if (existsSync(dir)) throw new Error("a parked copy already exists; keep it and retry");
    movePath(skill.directory, dir);
    records[name] = { name, source: skill.source, from: skill.directory, to: dir, at: new Date().toISOString(), description: skill.description };
    writeRecords(profile, records);
    return { name, enabled: false, movedTo: dir };
  }

  const record = records[name];
  if (!record) throw new Error("this skill is already enabled");
  if (!existsSync(record.to)) throw new Error("the parked copy is missing; restore it by hand");
  if (existsSync(record.from)) throw new Error("the original path is occupied; rename it first");
  mkdirSync(dirname(record.from), { recursive: true });
  movePath(record.to, record.from);
  delete records[name];
  writeRecords(profile, records);
  return { name, enabled: true, restoredTo: record.from };
}

/**
 * MCP servers as the manager and the settings document know them.
 * @param ctx Plugin context.
 * @returns Server items with transport, endpoint and live status.
 */
export async function listMcp(ctx) {
  const manager = safeGet(ctx, "mcpManager");
  const settings = safeGet(ctx, "settings");
  let servers = {};
  let baseServers = {};
  let userServers = {};
  let revision = null;
  try {
    const described = await settings?.describe?.({ redactSecrets: true });
    const ns = described?.find((item) => item.ns === "mcp-manager");
    revision = ns?.revision ?? null;
    servers = ns?.value?.servers ?? {};
    baseServers = ns?.base?.servers ?? {};
    userServers = ns?.user?.servers ?? {};
  } catch {
    servers = {};
    baseServers = {};
    userServers = {};
  }
  let live = [];
  try {
    live = manager?.list?.() ?? [];
  } catch {
    live = [];
  }
  const statusByName = new Map(live.map((item) => [item.name, item.status]));
  const zh = zhDictionary(profileOf(ctx));
  const items = Object.entries(servers).map(([name, entry]) => {
    const status = statusByName.get(name);
    return {
      kind: "mcp",
      name,
      transport: entry.transport ?? "stdio",
      icon: typeof entry.icon === "string" ? entry.icon : null,
      endpoint: entry.transport === "streamable-http" ? entry.url : [entry.command, ...(entry.args ?? [])].filter(Boolean).join(" "),
      descriptionZh:
        (typeof entry.description === "string" && /[\u3400-\u9fff]/.test(entry.description) ? entry.description : null) ??
        zh[name] ??
        mcpHint(name, entry.command, entry.args) ??
        mcpFallback(entry.transport),
      enabled: entry.enabled !== false,
      startupTimeoutMs: entry.startupTimeoutMs ?? null,
      toolCallTimeoutMs: entry.toolCallTimeoutMs ?? null,
      status: status?.state ?? (entry.enabled === false ? "disabled" : "unmounted"),
      error: status?.lastError ?? status?.error ?? null,
      tools: Array.isArray(status?.tools) ? status.tools.length : status?.toolCount ?? null,
      /** Base-layer servers are the installation's; only user-patch names are yours. */
      scope: Object.hasOwn(baseServers, name) ? "system" : "user",
      overridden: Object.hasOwn(baseServers, name) && Object.hasOwn(userServers, name),
    };
  });
  for (const item of live) {
    if (items.some((entry) => entry.name === item.name)) continue;
    items.push({
      kind: "mcp",
      name: item.name,
      transport: null,
      endpoint: null,
      descriptionZh: zh[item.name] ?? mcpFallback(null),
      icon: null,
      enabled: true,
      status: item.status?.state ?? "unknown",
      error: item.status?.lastError ?? null,
      tools: null,
      registered: !item.configured ? false : true,
      transient: !item.configured,
      scope: "system",
    });
  }
  return items.sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.name.localeCompare(b.name));
}

/**
 * Write one MCP server field through the settings service, which owns the
 * profile patch, its comment preservation and the revision check.
 * @param ctx Plugin context.
 * @param input `{name, enabled}`.
 * @returns Applied state.
 */
export async function toggleMcp(ctx, input) {
  const settings = safeGet(ctx, "settings");
  if (!settings?.mutate) throw new Error("settings service is unavailable");
  const name = String(input?.name ?? "").trim();
  if (!name) throw new Error("missing server name");
  await settings.mutate("mcp-manager", [
    { op: "set", path: ["servers", name, "enabled"], value: Boolean(input.enabled) },
  ]);
  return { name, enabled: Boolean(input.enabled) };
}

export async function removeMcp(ctx, input) {
  const settings = safeGet(ctx, "settings");
  if (!settings?.mutate) throw new Error("settings service is unavailable");
  if (!input?.acknowledge) throw new Error("missing acknowledgement");
  const name = String(input?.name ?? "").trim();
  if (!name) throw new Error("missing server name");
  await settings.mutate("mcp-manager", [{ op: "unset", path: ["servers", name] }]);
  return { name, removed: true };
}

export async function restartMcp(ctx, input) {
  const manager = safeGet(ctx, "mcpManager");
  if (!manager?.restart) throw new Error("mcpManager is unavailable");
  await manager.restart(String(input?.name ?? ""));
  return { name: String(input?.name ?? ""), restarted: true };
}

export async function probeMcp(ctx, input) {
  const manager = safeGet(ctx, "mcpManager");
  if (!manager?.probe) throw new Error("mcpManager is unavailable");
  const timeout = Number(input?.timeoutMs) > 0 ? Number(input.timeoutMs) : 20000;
  const result = await manager.probe(String(input?.name ?? ""), {
    signal: AbortSignal.timeout(timeout),
    timeoutMs: timeout,
  });
  return { name: String(input?.name ?? ""), probe: result };
}

/**
 * Agent presets as the registry lists them, joined with the inventory row
 * counts so a preset card says how much it mounts.
 * @param ctx Plugin context.
 * @returns Preset items, default marked.
 */
export async function listAgents(ctx) {
  const presets = safeGet(ctx, "agentPresets");
  let roster = [];
  try {
    roster = (await presets?.list?.()) ?? [];
  } catch {
    roster = [];
  }
  let defaultId = null;
  try {
    defaultId = presets?.defaultId ?? null;
  } catch {
    defaultId = null;
  }
  let inventory = [];
  const inv = safeGet(ctx, "pluginInventory");
  try {
    inventory = (await inv?.list?.())?.agentPresets ?? [];
  } catch {
    inventory = [];
  }
  const rowsByName = new Map(inventory.map((item) => [String(item.id), item.rows ?? []]));
  return roster
    .map((preset) => {
      // Shipped presets publish no name; a preset that names itself is a
      // declaration owned by its plugin or by the user who authored it.
      const builtIn = !preset.name && ["standard", "ptc", "minimal", "cordis"].includes(String(preset.id));
      return {
        kind: "agent",
        id: String(preset.id),
        name: preset.name || String(preset.id),
        description: preset.description ?? "",
        icon: typeof preset.icon === "string" ? preset.icon : null,
        order: preset.order ?? null,
        broken: preset.broken ?? null,
        builtIn,
        scope: builtIn ? "system" : "user",
        isDefault: String(preset.id) === String(defaultId ?? ""),
        rows: (rowsByName.get(String(preset.id)) ?? []).map((row) => ({
          module: row.moduleName,
          enabled: Boolean(row.enabled),
        })),
      };
    })
    .sort((a, b) => Number(a.order ?? 99) - Number(b.order ?? 99));
}

/**
 * Set the user-selected default preset through the same settings namespace the
 * Settings page writes.
 * @param ctx Plugin context.
 * @param input `{id}`.
 * @returns Applied default.
 */
export async function setAgentDefault(ctx, input) {
  const settings = safeGet(ctx, "settings");
  if (!settings?.mutate) throw new Error("settings service is unavailable");
  const id = String(input?.id ?? "").trim();
  if (!id) throw new Error("missing preset id");
  await settings.mutate("agent-preset-registry", [{ op: "set", path: ["selectedDefault"], value: id }]);
  return { id };
}

export async function buildConnections(ctx) {
  const profile = profileOf(ctx);
  const [skills, mcp, agents] = await Promise.all([listSkills(ctx), listMcp(ctx), listAgents(ctx)]);
  let plugins = 0;
  let builtinPlugins = 0;
  try {
    const bundles = await ctx.pluginManager?.listBundles?.();
    plugins = (bundles ?? []).filter((bundle) => bundle.installed).length;
    builtinPlugins = (bundles ?? []).filter((bundle) => !bundle.installed).length;
  } catch {
    plugins = 0;
    builtinPlugins = 0;
  }
  const scopeCount = (items) => ({
    user: items.filter((item) => item.scope === "user").length,
    system: items.filter((item) => item.scope === "system").length,
  });
  const skillCounts = scopeCount(skills);
  const mcpCounts = scopeCount(mcp);
  const agentCounts = scopeCount(agents);
  return {
    kind: "dsh-plugin-console/connections",
    generatedAt: new Date().toISOString(),
    profile: profile ? { name: profile.name ?? null } : null,
    counts: {
      plugins,
      builtinPlugins,
      skills: skills.length,
      skillsOn: skills.filter((item) => item.enabled).length,
      mcp: mcp.length,
      mcpOn: mcp.filter((item) => item.enabled).length,
      agents: agents.length,
      byScope: {
        user: {
          plugins,
          skills: skillCounts.user,
          mcp: mcpCounts.user,
          agents: agentCounts.user,
        },
        system: {
          plugins: builtinPlugins,
          skills: skillCounts.system,
          mcp: mcpCounts.system,
          agents: agentCounts.system,
        },
      },
    },
    skills,
    mcp,
    agents,
  };
}

/**
 * Mount the connection routes.
 * @param ctx Plugin context.
 * @param helpers Loopback and JSON helpers owned by the host half.
 * @returns Disposer, or null when the web server is absent.
 */
export function mountConnections(ctx, helpers) {
  const webServer = ctx.webServer;
  if (!webServer?.register) return null;
  const { isLoopback, sameOrigin, sendJson } = helpers;

  const handler = async (req, res) => {
    if (!isLoopback(req)) return sendJson(res, 403, { ok: false, error: "loopback only" });
    const url = new URL(req.url, "http://127.0.0.1");
    const path = url.pathname.slice(CONNECTIONS_PREFIX.length) || "/overview";
    const method = req.method ?? "GET";

    if (method === "GET" && path === "/overview") {
      try {
        return sendJson(res, 200, { ok: true, connections: await buildConnections(ctx) });
      } catch (error) {
        return sendJson(res, 500, { ok: false, error: String(error.message ?? error) });
      }
    }
    if (method === "GET" && path === "/search") {
      try {
        const query = url.searchParams.get("q") ?? "";
        const limit = Math.max(1, Math.min(30, Number(url.searchParams.get("limit")) || 12));
        const index = await buildIndex(ctx);
        return sendJson(res, 200, { ok: true, ...searchIndex(index, query, limit) });
      } catch (error) {
        return sendJson(res, 500, { ok: false, error: String(error.message ?? error) });
      }
    }
    if (method !== "POST") return sendJson(res, 405, { ok: false, error: "method not allowed" });
    if (!sameOrigin(req)) return sendJson(res, 403, { ok: false, error: "same-origin required" });

    let body = {};
    try {
      body = JSON.parse(await readBody(req) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "invalid JSON body" });
    }

    try {
      if (path === "/skill/toggle") return sendJson(res, 200, { ok: true, result: await toggleSkill(ctx, body) });
      if (path === "/mcp/toggle") return sendJson(res, 200, { ok: true, result: await toggleMcp(ctx, body) });
      if (path === "/mcp/restart") return sendJson(res, 200, { ok: true, result: await restartMcp(ctx, body) });
      if (path === "/mcp/remove") return sendJson(res, 200, { ok: true, result: await removeMcp(ctx, body) });
      if (path === "/mcp/probe") return sendJson(res, 200, { ok: true, result: await probeMcp(ctx, body) });
      if (path === "/agent/default") return sendJson(res, 200, { ok: true, result: await setAgentDefault(ctx, body) });
      return sendJson(res, 404, { ok: false, error: "unknown route" });
    } catch (error) {
      return sendJson(res, 400, { ok: false, error: String(error.message ?? error) });
    }
  };

  return webServer.register({ kind: "prefix", path: CONNECTIONS_PREFIX, handler });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) reject(new Error("body too large"));
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

export { CONNECTIONS_PREFIX, DISABLED_DIR, DISABLED_RECORD };
