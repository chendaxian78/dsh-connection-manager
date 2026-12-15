/**
 * dsh-connection-manager — management half.
 *
 * The "我的插件" console: every installed bundle with what it costs (size,
 * dependencies, rows, surfaces), what state it is in (enabled, failed, missing),
 * and the actions a manager needs — switch a bundle, switch a single row,
 * uninstall, update, and take a snapshot of the profile's control files before
 * anything destructive.
 *
 * Everything that changes the profile goes through the official
 * `pluginManager` service, so the same lock, atomic write and rollback the
 * official page relies on apply here too. This module only adds the read model
 * and the snapshot shelf.
 */
import { createRequire } from "node:module";
import { zhDictionary } from "./zh-seed.js";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  findPackageRoot,
  isLoopback,
  readJson,
  sameOrigin,
  sendJson,
} from "./index.js";

import { annotate, catalogStatus, ensureCatalog, similarFromCatalog } from "./market.js";

const MANAGE_PREFIX = "/plugin-manage";
const SNAPSHOT_ROOT = ".plugin-manage/snapshots";
const CONTROL_FILES = [
  "package.json",
  "cordis.patch.yml",
  "cordis.yml",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
];
const KEEP_SNAPSHOTS = 20;
const SIZE_FILE_LIMIT = 6000;
const SIZE_TIME_LIMIT_MS = 1500;

/** Profile control context, or null when the plugin runs outside a profile. */
function profileOf(ctx) {
  const profile = ctx.get?.("profileContext") ?? ctx.pluginManager?.profile ?? null;
  return profile && typeof profile.dir === "string" ? profile : null;
}

/**
 * Directory a bundle's own package resolves to.
 * @param ctx Plugin context.
 * @param name Bundle package name.
 * @returns Absolute directory, or null when it cannot be resolved.
 */
function bundleDirOf(ctx, name) {
  const profile = profileOf(ctx);
  const anchors = [];
  if (profile) anchors.push(join(profile.dir, "package.json"));
  try {
    return findPackageRoot(name, anchors);
  } catch {
    if (!profile) return null;
    const fallback = join(profile.dir, "node_modules", name);
    return existsSync(join(fallback, "package.json")) ? fallback : null;
  }
}

/**
 * Bytes and file count under a directory, bounded so one huge dependency tree
 * cannot stall the page. Nested `node_modules` and `.git` are skipped: a pnpm
 * profile keeps its dependencies beside the package, not inside it.
 * @param dir Absolute directory.
 * @returns Size facts; `partial` marks a walk that stopped at a limit.
 */
function directorySize(dir) {
  if (!dir || !existsSync(dir)) return { bytes: 0, files: 0, partial: false };
  const started = Date.now();
  let bytes = 0;
  let files = 0;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      const path = join(current, entry.name);
      let info;
      try {
        info = statSync(path);
      } catch {
        continue;
      }
      if (info.isDirectory()) {
        stack.push(path);
        continue;
      }
      bytes += info.size;
      files += 1;
      if (files >= SIZE_FILE_LIMIT || Date.now() - started > SIZE_TIME_LIMIT_MS) {
        return { bytes, files, partial: true };
      }
    }
  }
  return { bytes, files, partial: false };
}

/** Package manifest facts a manager acts on, or null when unreadable. */
function manifestOf(dir) {
  try {
    const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const deps = Object.keys(manifest.dependencies ?? {});
    const peers = Object.keys(manifest.peerDependencies ?? {});
    const scripts = manifest.scripts ?? {};
    return {
      name: String(manifest.name ?? ""),
      version: typeof manifest.version === "string" ? manifest.version : null,
      description: typeof manifest.description === "string" ? manifest.description : null,
      descriptionZh:
        typeof manifest.descriptionZh === "string"
          ? manifest.descriptionZh
          : typeof manifest.dsh?.descriptionZh === "string"
            ? manifest.dsh.descriptionZh
            : null,
      icon:
        typeof manifest.icon === "string"
          ? manifest.icon
          : typeof manifest.dsh?.icon === "string"
            ? manifest.dsh.icon
            : null,
      dependencies: deps,
      peerDependencies: peers,
      dependencyCount: deps.length + peers.length,
      /** Package scripts are the one place an install can run code on this machine. */
      installScripts: ["preinstall", "install", "postinstall", "prepare"].filter(
        (key) => typeof scripts[key] === "string",
      ),
      license: typeof manifest.license === "string" ? manifest.license : null,
    };
  } catch {
    return null;
  }
}

/**
 * Installed bundles with what they cost and what state they are in.
 * @param ctx Plugin context.
 * @returns The management snapshot, or null when no plugin manager is present.
 */
export async function buildManageOverview(ctx, config) {
  const manager = ctx.pluginManager;
  if (!manager || typeof manager.listBundles !== "function") return null;
  const started = Date.now();
  const [plugins, bundles] = await Promise.all([
    typeof manager.listPlugins === "function" ? manager.listPlugins() : [],
    manager.listBundles(),
  ]);
  const entries = new Map(plugins.map((entry) => [String(entry.entryId), entry]));
  const profile = profileOf(ctx);
  const zh = zhDictionary(profile);

  // Installation-provided bundles (dsh-base, dsh-web-app, the optional apps)
  // make up the app itself. They are counted, never listed, never switched:
  // closing one of their rows is how a profile stops booting.
  const managed = bundles.filter((bundle) => bundle.installed === true);
  const hidden = bundles.filter((bundle) => bundle.installed !== true);

  const rowsByBundle = managed.map((bundle) => ({
    name: bundle.name,
    rows: bundle.rows ?? [],
    overrides: bundle.overrides ?? [],
  }));
  // Only a live bundle makes a row id collision real: shipped templates that
  // are switched off keep their rows declared and would otherwise flag every
  // built-in row as shared.
  const liveBundles = new Set(managed.filter((bundle) => bundle.enabled).map((bundle) => bundle.name));
  const ownerOfRow = new Map();
  for (const bundle of rowsByBundle) {
    if (!liveBundles.has(bundle.name)) continue;
    for (const row of bundle.rows) {
      const owners = ownerOfRow.get(row.rowId) ?? [];
      owners.push(bundle.name);
      ownerOfRow.set(row.rowId, owners);
    }
  }

  const dirCache = new Map();
  const sizeCache = new Map();
  const packages = managed.map((bundle) => {
    const dir = bundleDirOf(ctx, bundle.name);
    const cacheKey = dir ?? bundle.name;
    if (!dirCache.has(cacheKey)) dirCache.set(cacheKey, dir ? manifestOf(dir) : null);
    if (!sizeCache.has(cacheKey)) sizeCache.set(cacheKey, directorySize(dir));
    const manifest = dirCache.get(cacheKey);
    const size = sizeCache.get(cacheKey);

    const rows = (bundle.rows ?? []).map((row) => {
      const live = row.entryId === undefined ? undefined : entries.get(String(row.entryId));
      const owners = ownerOfRow.get(row.rowId) ?? [];
      return {
        rowId: row.rowId,
        moduleName: row.moduleName,
        entryId: row.entryId === undefined ? null : String(row.entryId),
        label: row.meta?.title ?? null,
        enabled: live ? live.enabled : null,
        fiberPhase: live?.fiberPhase ?? null,
        diagnostic: live?.diagnostic ?? null,
        /** Other bundles declaring the same row id: a collision the loader refuses. */
        sharedWith: owners.filter((owner) => owner !== bundle.name),
      };
    });

    const failed = rows.filter((row) => row.fiberPhase === "failed").length;
    const off = rows.filter((row) => row.enabled === false).length;
    const missing = bundle.availability === "missing";

    return {
      name: bundle.name,
      version: bundle.version ?? manifest?.version ?? null,
      description: bundle.description ?? manifest?.description ?? null,
      zhDescription: zh[bundle.name] ?? null,
      official: Boolean(bundle.official),
      installed: Boolean(bundle.installed),
      enabled: Boolean(bundle.enabled),
      removable: Boolean(bundle.removable),
      optional: Boolean(bundle.optional),
      availability: bundle.availability ?? null,
      update: bundle.update ?? null,
      source: bundle.source ?? null,
      readOnlyReason: bundle.readOnlyReason ?? null,
      error: bundle.error ?? null,
      dir,
      size,
      manifest,
      rows,
      overrides: bundle.overrides ?? [],
      health: {
        failed,
        off,
        missing,
        /** A bundle selecting rows that no live entry carries did not load. */
        unloaded: rows.filter((row) => row.entryId === null).length,
      },
      /** Why this bundle cannot be switched or removed, when it cannot. */
      blocked: bundle.error?.code ?? bundle.readOnlyReason ?? null,
    };
  });

  const totals = {
    bundles: packages.length,
    enabled: packages.filter((pkg) => pkg.enabled).length,
    disabled: packages.filter((pkg) => !pkg.enabled).length,
    failed: packages.reduce((sum, pkg) => sum + pkg.health.failed, 0),
    missing: packages.filter((pkg) => pkg.health.missing).length,
    removable: packages.filter((pkg) => pkg.removable).length,
    updatable: packages.filter((pkg) => pkg.update === "registry").length,
    bytes: packages.reduce((sum, pkg) => sum + pkg.size.bytes, 0),
    rows: packages.reduce((sum, pkg) => sum + pkg.rows.length, 0),
    /** Installation-provided bundles held out of the list, counted so the page can say so. */
    hidden: hidden.length,
    hiddenRows: hidden.reduce((sum, bundle) => sum + (bundle.rows?.length ?? 0), 0),
  };

  // The catalog only decorates: a missing or slow one must never fail the page.
  let market = catalogStatus(ctx, config);
  let matched = 0;
  try {
    const result = annotate(ctx, config, packages);
    matched = result.matched;
    market = result.market;
  } catch {
    /* decoration only */
  }
  totals.catalogued = matched;

  return {
    profile: profile ? { name: profile.name, dir: profile.dir } : null,
    totals,
    packages,
    market,
    snapshots: listSnapshots(ctx),
    timing: { ms: Date.now() - started },
  };
}

/**
 * Built-in bundles: the ones that make up the app. They live on their own page
 * because switching one can stop the profile from booting, and mixing them into
 * the installed list makes that too easy to do by accident.
 * @param ctx Plugin context.
 * @returns The built-in catalogue, or null without a plugin manager.
 */
export async function buildBuiltinOverview(ctx) {
  const zh = zhDictionary(profileOf(ctx));
  const manager = ctx.pluginManager;
  if (!manager || typeof manager.listBundles !== "function") return null;
  const started = Date.now();
  const bundles = await manager.listBundles();
  const builtins = bundles.filter((bundle) => bundle.installed !== true);
  const profile = profileOf(ctx);

  const packages = builtins.map((bundle) => {
    const dir = bundleDirOf(ctx, bundle.name);
    const manifest = dir ? manifestOf(dir) : null;
    const rows = bundle.rows ?? [];
    return {
      name: bundle.name,
      version: bundle.version ?? manifest?.version ?? null,
      description: bundle.description ?? manifest?.description ?? null,
      zhDescription: zh[bundle.name] ?? null,
      enabled: Boolean(bundle.enabled),
      official: Boolean(bundle.official) || bundle.name.startsWith("@deepseek-ai/"),
      /** Optional bundles can be switched off without losing the app itself. */
      optional: bundle.optional === true,
      core: bundle.optional !== true,
      availability: bundle.availability ?? null,
      update: bundle.update ?? null,
      source: bundle.source ?? null,
      readOnlyReason: bundle.readOnlyReason ?? null,
      error: bundle.error ?? null,
      rows: rows.length,
      rowIds: rows.map((row) => row.rowId).slice(0, 12),
    };
  });

  const totals = {
    bundles: packages.length,
    enabled: packages.filter((pkg) => pkg.enabled).length,
    disabled: packages.filter((pkg) => !pkg.enabled).length,
    core: packages.filter((pkg) => pkg.core).length,
    optional: packages.filter((pkg) => pkg.optional).length,
    rows: packages.reduce((sum, pkg) => sum + pkg.rows, 0),
  };

  return {
    profile: profile ? { name: profile.name, dir: profile.dir } : null,
    totals,
    packages,
    timing: { ms: Date.now() - started },
  };
}

/**
 * Whether a built-in bundle may be switched, and what the caller must prove.
 *
 * Built-ins stay 403 by default: the management list is not allowed to touch
 * them. Only the built-in page may, and only with an acknowledged request; the
 * core bundles (the ones whose loss stops a boot) additionally require the
 * bundle name to be typed, so a stray click cannot take the app down.
 * @param bundle Bundle row from the plugin manager.
 * @param body Parsed request body.
 * @returns null when allowed, otherwise an HTTP status and message.
 */
export function builtinToggleGuard(bundle, body) {
  if (body?.scope !== "built-in") return { status: 403, error: "built-in bundle is read-only" };
  if (body?.acknowledge !== true) return { status: 403, error: "built-in change needs acknowledgement" };
  if (bundle.optional !== true && String(body?.typed ?? "") !== bundle.name) {
    return { status: 400, error: "core bundle: type the bundle name to confirm" };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Snapshots: the control files, copied aside before a destructive act. */
/* ------------------------------------------------------------------ */

function snapshotRoot(ctx) {
  const profile = profileOf(ctx);
  return profile ? join(profile.dir, SNAPSHOT_ROOT) : null;
}

/**
 * Copy the profile's control files aside.
 * @param ctx Plugin context.
 * @param label Short reason, shown in the shelf.
 * @returns The snapshot record, or null without a profile.
 */
export function createSnapshot(ctx, label) {
  const profile = profileOf(ctx);
  const root = snapshotRoot(ctx);
  if (!profile || !root) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const slug = String(label ?? "manual")
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "manual";
  const id = `${stamp}-${slug}`;
  const dir = join(root, id);
  mkdirSync(dir, { recursive: true });
  const files = [];
  for (const file of CONTROL_FILES) {
    const source = join(profile.dir, file);
    if (!existsSync(source)) continue;
    copyFileSync(source, join(dir, file));
    files.push(file);
  }
  const record = { id, label: String(label ?? "manual").slice(0, 80), createdAt: new Date().toISOString(), files };
  writeFileSync(join(dir, "meta.json"), `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
  pruneSnapshots(ctx);
  return record;
}

/** Newest-first snapshot records; an unreadable shelf reads as empty. */
export function listSnapshots(ctx) {
  const root = snapshotRoot(ctx);
  if (!root || !existsSync(root)) return [];
  const records = [];
  for (const name of readdirSync(root)) {
    const meta = join(root, name, "meta.json");
    if (!existsSync(meta)) continue;
    try {
      records.push(JSON.parse(readFileSync(meta, "utf8")));
    } catch {
      /* a broken record is skipped, not fatal */
    }
  }
  return records.sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
}

function pruneSnapshots(ctx) {
  const root = snapshotRoot(ctx);
  if (!root) return;
  const records = listSnapshots(ctx);
  for (const record of records.slice(KEEP_SNAPSHOTS)) {
    try {
      rmSync(join(root, record.id), { recursive: true, force: true });
    } catch {
      /* keeping one extra snapshot is not worth failing the write */
    }
  }
}

/**
 * Put the control files of one snapshot back.
 * @param ctx Plugin context.
 * @param id Snapshot id from the shelf.
 * @returns The restored file names, or null when the snapshot is unknown.
 */
export function restoreSnapshot(ctx, id) {
  const profile = profileOf(ctx);
  const root = snapshotRoot(ctx);
  if (!profile || !root) return null;
  if (typeof id !== "string" || id === "" || id.includes("/") || id.includes("..")) return null;
  const dir = join(root, id);
  if (!existsSync(dir)) return null;
  const restored = [];
  for (const file of CONTROL_FILES) {
    const source = join(dir, file);
    if (!existsSync(source)) continue;
    copyFileSync(source, join(profile.dir, file));
    restored.push(file);
  }
  return { id, restored, needsRestart: true };
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

async function bundleNamed(ctx, name) {
  if (typeof name !== "string" || name === "") return null;
  const bundles = await ctx.pluginManager.listBundles();
  return bundles.find((bundle) => bundle.name === name) ?? null;
}

/* ------------------------------------------------------------------ */
/* "Same kind": neighbours on the registry, so a manager can compare.  */
/* ------------------------------------------------------------------ */

/** Words that describe every plugin and therefore distinguish none. */
const GENERIC_TOKENS = new Set([
  "dsh",
  "deepseek",
  "plugin",
  "plugins",
  "manager",
  "client",
  "web",
  "app",
  "core",
  "base",
  "kit",
  "tool",
  "tools",
  "ui",
  "the",
  "and",
  "for",
  "with",
]);

/** Meaningful words in a package name: scope dropped, generic words removed. */
function similarTokens(name) {
  return String(name ?? "")
    .replace(/^@[^/]+\//, "")
    .split(/[^a-z0-9]+/i)
    .map((token) => token.toLowerCase())
    .filter((token) => token.length > 2 && !GENERIC_TOKENS.has(token))
    .slice(0, 4);
}

/**
 * One registry search, bounded. `null` means the registry refused or timed out,
 * which the caller reports as "cannot search" rather than "nothing found".
 * @param text Registry search text.
 * @param size How many hits to ask for.
 * @returns Package records, or null.
 */
async function searchRegistry(text, size) {
  const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(text)}&size=${size}`;
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(5000),
      headers: { accept: "application/json" },
    });
    if (!response.ok) return null;
    const payload = await response.json();
    return Array.isArray(payload?.objects) ? payload.objects : [];
  } catch {
    return null;
  }
}

/**
 * Packages that do roughly what this one does.
 *
 * The registry has no "similar to" endpoint, so two queries are merged: the
 * plugin keyword (the ecosystem's own tag) and the name's meaningful words.
 * A candidate must mention DSH somewhere, and the current package is dropped.
 * @param ctx Plugin context.
 * @param name Installed package name.
 * @returns Ranked candidates, or a refusal reason when the registry is unreachable.
 */
async function findSimilarPlugins(ctx, name) {
  const tokens = similarTokens(name);
  const text = tokens.length > 0 ? `${tokens.join(" ")} dsh` : "dsh plugin";
  const [tagged, named] = await Promise.all([
    searchRegistry("keywords:dsh-plugin", 80),
    searchRegistry(text, 40),
  ]);
  if (tagged === null && named === null) return { status: "refused", reason: "network" };

  const installedNames = new Set(
    (await ctx.pluginManager.listBundles()).filter((bundle) => bundle.installed === true).map((bundle) => bundle.name),
  );
  const merged = new Map();
  for (const hit of [...(tagged ?? []), ...(named ?? [])]) {
    const pkg = hit?.package;
    if (!pkg || typeof pkg.name !== "string" || pkg.name === name) continue;
    const haystack = `${pkg.name} ${pkg.description ?? ""} ${(pkg.keywords ?? []).join(" ")}`.toLowerCase();
    if (!haystack.includes("dsh")) continue;
    const previous = merged.get(pkg.name);
    if (previous && previous.score >= 1) continue;
    let score = 0;
    const lowerName = pkg.name.toLowerCase();
    const lowerDescription = String(pkg.description ?? "").toLowerCase();
    for (const token of tokens) {
      if (lowerName.includes(token)) score += 3;
      if (lowerDescription.includes(token)) score += 1;
    }
    // The same package short name under another scope is the strongest signal
    // there is: it is, by construction, the same kind of thing.
    if (lowerName.split("/").pop() === String(name).toLowerCase().split("/").pop()) score += 6;
    if ((pkg.keywords ?? []).includes("dsh-plugin")) score += 2;
    if (installedNames.has(pkg.name)) score += 1;
    merged.set(pkg.name, {
      name: pkg.name,
      version: pkg.version ?? null,
      description: pkg.description ?? null,
      date: pkg.date ?? null,
      url: pkg.links?.npm ?? `https://www.npmjs.com/package/${pkg.name}`,
      installed: installedNames.has(pkg.name),
      score,
    });
  }

  const results = [...merged.values()]
    .sort((a, b) => b.score - a.score || String(a.name).localeCompare(String(b.name)))
    .slice(0, 8);
  return { status: "ok", query: text, tokens, results };
}

/**
 * Mount the management routes.
 * @param ctx Plugin context.
 * @returns The registered route's disposer.
 */
/** Latest published version per package, so "update" means newer, not just "registry-installed". */
const LATEST_CACHE = new Map();
const LATEST_TTL_MS = 10 * 60 * 1000;
const LATEST_MISS_TTL_MS = 3 * 60 * 1000;

async function npmLatest(name) {
  const now = Date.now();
  const hit = LATEST_CACHE.get(name);
  if (hit && now - hit.at < (hit.version ? LATEST_TTL_MS : LATEST_MISS_TTL_MS)) return hit.version;
  try {
    const response = await fetch(`https://registry.npmjs.org/${name.replace("/", "%2f")}/latest`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.json();
    const version = typeof body?.version === "string" ? body.version : null;
    LATEST_CACHE.set(name, { version, at: now });
    return version;
  } catch {
    LATEST_CACHE.set(name, { version: null, at: now });
    return null;
  }
}

/**
 * Which installed bundles have a newer registry release.
 * @param ctx Plugin context.
 * @param force Skip the per-name cache after a manual check.
 * @returns `{name, current, latest}` rows where latest differs from current.
 */
async function buildUpdates(ctx, force = false) {
  if (force) LATEST_CACHE.clear();
  const bundles = await ctx.pluginManager.listBundles();
  const targets = bundles.filter(
    (bundle) => bundle.installed === true && bundle.update === "registry" && bundle.version,
  );
  const rows = await Promise.all(
    targets.map(async (bundle) => ({
      name: bundle.name,
      current: bundle.version,
      latest: await npmLatest(bundle.name),
      channel: bundle.update,
    })),
  );
  return rows.filter((row) => row.latest && row.latest !== row.current);
}

export function mountManage(ctx, config = {}) {
  const log = ctx.logger ?? console;
  const webServer = ctx.webServer;

  const handle = async (req, res) => {
    try {
      if (!isLoopback(req)) {
        sendJson(res, 403, { ok: false, error: "forbidden" });
        return;
      }
      const url = new URL(String(req.url ?? "/"), "http://localhost");
      const path = url.pathname.slice(MANAGE_PREFIX.length) || "/";
      const mutating = req.method === "POST";
      if (mutating && !sameOrigin(req)) {
        sendJson(res, 403, { ok: false, error: "cross-origin" });
        return;
      }

      if (path === "/updates" && req.method === "GET") {
        const updates = await buildUpdates(ctx, url.searchParams.get("refresh") === "1");
        sendJson(res, 200, { ok: true, updates });
        return;
      }

      if (path === "/overview" && req.method === "GET") {
        const overview = await buildManageOverview(ctx, config);
        sendJson(res, 200, { ok: true, overview });
        return;
      }

      if (path === "/bundle-toggle" && mutating) {
        const body = await readJson(req);
        const bundle = await bundleNamed(ctx, String(body.name ?? ""));
        if (!bundle) {
          sendJson(res, 404, { ok: false, error: "unknown bundle" });
          return;
        }
        const builtin = bundle.installed !== true;
        if (builtin) {
          const refusal = builtinToggleGuard(bundle, body);
          if (refusal) {
            sendJson(res, refusal.status, { ok: false, error: refusal.error });
            return;
          }
        }
        if (bundle.readOnlyReason) {
          sendJson(res, 409, { ok: false, error: bundle.readOnlyReason });
          return;
        }
        // A built-in switch is the one edit that can leave a profile unable to
        // boot, so it always leaves a snapshot behind before touching anything.
        const snapshot = builtin ? createSnapshot(ctx, `builtin-${bundle.name}-${body.enabled === true ? "on" : "off"}`) : null;
        const result = await ctx.pluginManager.setBundleEnabled(bundle.name, body.enabled === true);
        sendJson(res, 200, { ok: true, snapshot, result });
        return;
      }

      if (path === "/row-toggle" && mutating) {
        const body = await readJson(req);
        const entryId = String(body.entryId ?? "").trim();
        if (!entryId) {
          sendJson(res, 400, { ok: false, error: "entryId is required" });
          return;
        }
        const bundles = await ctx.pluginManager.listBundles();
        const owner = bundles.find(
          (bundle) => (bundle.rows ?? []).some((row) => row.entryId !== undefined && String(row.entryId) === entryId),
        );
        if (owner === undefined || owner.installed !== true) {
          sendJson(res, 403, { ok: false, error: "built-in row is read-only", bundle: owner?.name ?? null });
          return;
        }
        const result = await ctx.pluginManager.setPluginEnabled(entryId, body.enabled === true);
        sendJson(res, 200, { ok: true, result });
        return;
      }

      if (path === "/uninstall/preview" && mutating) {
        const body = await readJson(req);
        const bundle = await bundleNamed(ctx, String(body.name ?? ""));
        if (!bundle) {
          sendJson(res, 404, { ok: false, error: "unknown bundle" });
          return;
        }
        const dir = bundleDirOf(ctx, bundle.name);
        const manifest = dir ? manifestOf(dir) : null;
        sendJson(res, 200, {
          ok: true,
          preview: {
            name: bundle.name,
            version: bundle.version ?? manifest?.version ?? null,
            removable: Boolean(bundle.removable),
            readOnlyReason: bundle.readOnlyReason ?? null,
            error: bundle.error ?? null,
            installed: Boolean(bundle.installed),
            rows: bundle.rows ?? [],
            overrides: bundle.overrides ?? [],
            size: directorySize(dir),
            dependencies: manifest?.dependencies ?? [],
            /** An uninstall of a selected bundle also drops it from the profile manifest. */
            removesFromManifest: Boolean(bundle.installed),
            needsRestart: bundle.update !== undefined || Boolean(bundle.availalability === "profile"),
          },
        });
        return;
      }

      if (path === "/uninstall" && mutating) {
        const body = await readJson(req);
        const bundle = await bundleNamed(ctx, String(body.name ?? ""));
        if (!bundle) {
          sendJson(res, 404, { ok: false, error: "unknown bundle" });
          return;
        }
        if (bundle.installed !== true) {
          sendJson(res, 403, { ok: false, error: "built-in bundle is read-only" });
          return;
        }
        if (!bundle.removable) {
          sendJson(res, 409, { ok: false, error: bundle.readOnlyReason ?? bundle.error?.code ?? "not-removable" });
          return;
        }
        const snapshot = createSnapshot(ctx, `uninstall-${bundle.name}`);
        const result = await ctx.pluginManager.removeBundle(bundle.name);
        sendJson(res, 200, { ok: true, snapshot, result });
        return;
      }

      if (path === "/update/check" && mutating) {
        const body = await readJson(req);
        const bundle = await bundleNamed(ctx, String(body.name ?? ""));
        if (!bundle) {
          sendJson(res, 404, { ok: false, error: "unknown bundle" });
          return;
        }
        if (bundle.installed !== true) {
          sendJson(res, 403, { ok: false, error: "built-in bundle is read-only" });
          return;
        }
        if (typeof ctx.pluginManager.listVersions !== "function") {
          sendJson(res, 501, { ok: false, error: "listVersions unavailable" });
          return;
        }
        const list = await ctx.pluginManager.listVersions(bundle.name);
        sendJson(res, 200, { ok: true, list });
        return;
      }

      if (path === "/update" && mutating) {
        const body = await readJson(req);
        const bundle = await bundleNamed(ctx, String(body.name ?? ""));
        if (!bundle) {
          sendJson(res, 404, { ok: false, error: "unknown bundle" });
          return;
        }
        if (bundle.installed !== true) {
          sendJson(res, 403, { ok: false, error: "built-in bundle is read-only" });
          return;
        }
        const version = String(body.version ?? "").trim();
        if (!version) {
          sendJson(res, 400, { ok: false, error: "version is required" });
          return;
        }
        const snapshot = createSnapshot(ctx, `update-${bundle.name}-${version}`);
        const result = await ctx.pluginManager.updateBundle(bundle.name, version);
        sendJson(res, 200, { ok: true, snapshot, result });
        return;
      }

      if (path === "/market" && req.method === "GET") {
        sendJson(res, 200, { ok: true, market: await ensureCatalog(ctx, config) });
        return;
      }

      if (path === "/market/refresh" && mutating) {
        const market = await ensureCatalog(ctx, config, { force: true });
        sendJson(res, market.status === "ready" ? 200 : 502, { ok: market.status === "ready", market });
        return;
      }

      if (path === "/builtins" && req.method === "GET") {
        const overview = await buildBuiltinOverview(ctx);
        sendJson(res, 200, { ok: true, overview });
        return;
      }

      if (path === "/similar" && mutating) {
        const body = await readJson(req);
        const name = String(body.name ?? "");
        if (!name) {
          sendJson(res, 400, { ok: false, error: "name is required" });
          return;
        }
        const installed = new Set(
          (await ctx.pluginManager.listBundles())
            .filter((bundle) => bundle.installed === true)
            .map((bundle) => bundle.name),
        );
        const curated = similarFromCatalog(ctx, config, name, installed);
        if (curated.length > 0) {
          sendJson(res, 200, {
            ok: true,
            status: "ok",
            source: "catalog",
            tokens: [],
            results: curated.map((record) => ({
              name: record.npm,
              version: record.version,
              description: record.description?.zh ?? record.description?.en ?? null,
              date: null,
              url: record.page ?? `https://www.npmjs.com/package/${record.npm}`,
              installed: record.installed,
              score: 0,
              stars: record.stars,
              downloads: record.downloads,
              category: record.categoryTitle ? record.categoryTitle.zh ?? record.categoryTitle.en : null,
            })),
          });
          return;
        }
        const similar = await findSimilarPlugins(ctx, name);
        sendJson(res, 200, { ok: true, ...similar });
        return;
      }

      if (path === "/snapshots" && req.method === "GET") {
        sendJson(res, 200, { ok: true, snapshots: listSnapshots(ctx) });
        return;
      }

      if (path === "/snapshot" && mutating) {
        const body = await readJson(req);
        const snapshot = createSnapshot(ctx, String(body.label ?? "manual"));
        sendJson(res, snapshot ? 200 : 503, { ok: Boolean(snapshot), snapshot });
        return;
      }

      if (path === "/restore" && mutating) {
        const body = await readJson(req);
        const restored = restoreSnapshot(ctx, String(body.id ?? ""));
        if (!restored) {
          sendJson(res, 404, { ok: false, error: "unknown snapshot" });
          return;
        }
        sendJson(res, 200, { ok: true, restore: restored });
        return;
      }

      sendJson(res, 404, { ok: false, error: "not found" });
    } catch (error) {
      log?.warn?.(`[plugin-console] manage: ${String(error?.stack ?? error)}`);
      sendJson(res, 500, {
        ok: false,
        error: String(error?.message ?? error),
        code: error?.code ?? null,
      });
    }
  };

  return webServer.register({
    kind: "prefix",
    // Literal, for the same reason as the surface route: the scanner reads it.
    path: "/plugin-manage",
    handler: handle,
  });
}

export { MANAGE_PREFIX, CONTROL_FILES, similarTokens };
