/**
 * dsh-connection-manager — Host half.
 *
 * One question this answers: "which plugin row put this tool / command /
 * prompt section / route / UI slot into my session — and can I switch just
 * that row off?"
 *
 * Data comes from three layers:
 *   1. the official `pluginManager` service — bundles, their declared rows,
 *      the live entry each row owns, enablement and fiber phase;
 *   2. the package on disk — resolved from the profile or from the DSH
 *      installation, then read for registration call sites;
 *   3. the live loader state, joined by `entryId`.
 *
 * The scan is deliberately static: registration names that are computed at
 * runtime cannot be seen, so every surface carries its source hit and the view
 * labels itself "static". Nothing here writes to the profile itself — a
 * toggle is delegated to `pluginManager.setPluginEnabled`, which owns the
 * comment-preserving patch edit and the HMR application.
 */

import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { mountManage } from "./manage.js";
import { mountConnections } from "./connections.js";
import { dirname, join, resolve as resolvePath, basename } from "node:path";
import { fileURLToPath } from "node:url";

const name = "dsh-connection-manager";

/** `webServer` mounts the route; `pluginManager` is the only writer we call.
 *  The inventory gateway is read through `ctx.get` so a host without it still
 *  serves the app layer, just without the Agent-preset section. */
const inject = ["webServer", "pluginManager"];

const ROUTE_PREFIX = "/plugin-console";

/** Package scans survive across requests; only the live entry status is re-read. */
const SCAN_CACHE = new Map();

const DEFAULT_CONFIG = Object.freeze({
  /** Static scan on/off; off keeps the structural view and skips file reads. */
  scan: true,
  /** Total bytes one row's files may contribute before the scan stops. */
  maxScanBytes: 3_000_000,
  /** Files one row may contribute; the main entry and the client entry come first. */
  maxScanFiles: 10,
  /** How long one package's scan result is reused, keyed by root + mtime. */
  cacheTtlMs: 60_000,
  /**
   * DSH market catalog used to title and describe installed plugins.
   * Empty means the community directory; an absolute path serves an internal
   * catalog cut in the same shape.
   */
  catalog: "",
  /** How long the normalized catalog index is reused before it counts as stale. */
  catalogTtlMs: 24 * 60 * 60 * 1000,
});

/** Registration call sites this scanner recognises, in display order. */
const SURFACE_KINDS = ["tool", "command", "prompt", "route", "slot"];

/** One bounded-window pattern per surface kind. A hit keeps its file and line. */
const PATTERNS = Object.freeze([
  {
    kind: "tool",
    // defineTool({ name: "x" }) — the tool table entry the model sees.
    re: /defineTool\s*\(\s*\{[\s\S]{0,600}?\bname\s*:\s*[`'"]([A-Za-z0-9_$.:/-]{2,80})[`'"]/g,
  },
  {
    kind: "command",
    // ctx.commands.register({ definitionId, name: "compact", ... })
    re: /commands\s*\.\s*register\s*\(\s*\{[\s\S]{0,500}?\bname\s*:\s*[`'"]([A-Za-z0-9_$-]{1,40})[`'"]/g,
  },
  {
    kind: "prompt",
    // ctx.systemPrompt.section({ name: "x", order, text })
    re: /systemPrompt\s*\.\s*section\s*\(\s*\{[\s\S]{0,500}?\bname\s*:\s*[`'"]([A-Za-z0-9_$.:/-]{2,80})[`'"]/g,
  },
  {
    kind: "route",
    // webServer.register({ kind: "prefix", path: "/x" }) / connection.fetch.register({ path })
    re: /(?:webServer|fetch)\s*\.\s*register\s*\(\s*\{[\s\S]{0,400}?\bpath\s*:\s*[`'"]([^`'"]{1,120})[`'"]/g,
  },
  {
    kind: "slot",
    // ctx.slots.register({ name: "plugins.tab", ... }) — browser half only.
    re: /slots\s*\.\s*register\s*\(\s*\{[\s\S]{0,400}?\bname\s*:\s*[`'"]([A-Za-z][\w.]{1,60})[`'"]/g,
  },
]);

/** Cap per kind per row, so one generated table cannot bloat the payload. */
const MAX_ITEMS_PER_KIND = 40;

/** How much of one file the scanner reads; a minified bundle above this is skipped whole. */
const MAX_FILE_BYTES = 1_200_000;

/**
 * Offsets a loopback request may come from. Anything else is refused before it
 * can read the profile's plugin list.
 * @param req Node request.
 * @returns Whether the client address is loopback.
 */
export function isLoopback(req) {
  const address = req.socket?.remoteAddress ?? "";
  return (
    address === "127.0.0.1" ||
    address === "::1" ||
    address === "::ffff:127.0.0.1" ||
    address.startsWith("127.")
  );
}

/**
 * Whether a mutating request is same-origin: a browser on another origin sends
 * an Origin header that cannot match this Host, and no-Origin requests are the
 * local non-browser callers this route already trusts.
 * @param req Node request.
 * @returns Whether the request may mutate.
 */
export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (typeof origin !== "string" || origin === "") return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

export function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

export function readJson(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

/**
 * The package name a loader row names, stripped of its subpath.
 * @param spec Module specifier such as `@scope/pkg/sub` or `/abs/dir`.
 * @returns Package name, or the spec itself when it is a path.
 */
export function packageNameOf(spec) {
  const text = String(spec ?? "").trim();
  if (!text) return "";
  if (text.startsWith(".") || text.startsWith("/") || /^[A-Za-z]:[\\/]/.test(text)) return text;
  const parts = text.split("/");
  return text.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

/**
 * Anchors `createRequire` may resolve from, most specific first: the profile
 * this plugin is installed into, the running DSH entry, then the cwd.
 * @returns Absolute file paths usable as resolution anchors.
 */
function resolutionAnchors() {
  const anchors = [];
  try {
    const here = fileURLToPath(import.meta.url);
    // <profile>/node_modules/dsh-connection-manager/lib/index.js → <profile>/package.json
    anchors.push(join(dirname(here), "..", "..", "..", "package.json"));
  } catch {
    /* a non-file URL keeps the remaining anchors */
  }
  if (process.argv[1]) anchors.push(process.argv[1]);
  anchors.push(join(process.cwd(), "package.json"));
  return anchors;
}

/**
 * Walk up from a file to the package.json that owns it.
 * @param file Absolute file path.
 * @returns Absolute package.json path, or null.
 */
function packageJsonUp(file) {
  let dir = dirname(file);
  for (let depth = 0; depth < 12; depth += 1) {
    const candidate = join(dir, "package.json");
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * Resolve the directory a row's module lives in.
 * @param moduleName Module specifier the loader row names.
 * @param anchors Resolution anchors.
 * @returns Absolute package root, or null when nothing resolves.
 */
export function findPackageRoot(moduleName, anchors = resolutionAnchors()) {
  const pkg = packageNameOf(moduleName);
  if (!pkg) return null;
  // A local path is its own root; the row may name a directory or a file.
  if (pkg.startsWith("/") || /^[A-Za-z]:[\\/]/.test(pkg) || pkg.startsWith(".")) {
    const abs = resolvePath(pkg);
    if (existsSync(abs)) {
      try {
        return statSync(abs).isDirectory() ? abs : dirname(abs);
      } catch {
        return null;
      }
    }
    return null;
  }
  for (const anchor of anchors) {
    try {
      const require = createRequire(anchor);
      try {
        return dirname(require.resolve(`${pkg}/package.json`));
      } catch {
        /* the manifest may not be exported; resolve the entry instead */
      }
      const entry = require.resolve(pkg);
      const manifest = packageJsonUp(entry);
      if (manifest) return dirname(manifest);
    } catch {
      /* try the next anchor */
    }
  }
  return null;
}

function readManifest(root) {
  try {
    return JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  } catch {
    return null;
  }
}

/**
 * The file an `exports` subpath resolves to, for the string and object forms
 * DSH packages actually use.
 * @param exports Package `exports` field.
 * @param key Subpath key such as `./client`.
 * @returns Relative file path, or null.
 */
export function exportTarget(exports, key) {
  if (typeof exports === "string") return key === "." ? exports : null;
  if (!exports || typeof exports !== "object") return null;
  const value = exports[key];
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    for (const condition of ["default", "import", "require", "node"]) {
      if (typeof value[condition] === "string") return value[condition];
    }
  }
  return null;
}

/**
 * The `exports` key a loader row's subpath names.
 * @param spec Module specifier such as `@scope/pkg/tools`.
 * @returns Subpath key such as `./tools`, or null for a bare package.
 */
export function subpathKey(spec) {
  const text = String(spec ?? "").trim();
  if (!text || text.startsWith(".") || text.startsWith("/")) return null;
  const parts = text.split("/");
  const rest = text.startsWith("@") ? parts.slice(2) : parts.slice(1);
  return rest.length > 0 ? `./${rest.join("/")}` : null;
}

/**
 * Every `.js` file under `lib/`, depth-first and bounded, so a compiled file
 * that lives in `lib/types/` is read as well as the top-level entry.
 * @param root Package root.
 * @param limit Maximum files to return.
 * @returns Absolute file paths.
 */
function libFiles(root, limit) {
  const out = [];
  const walk = (dir, depth) => {
    if (out.length >= limit || depth > 3) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (out.length >= limit) return;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (entry.isFile() && entry.name.endsWith(".js")) out.push(full);
    }
  };
  walk(join(root, "lib"), 0);
  return out;
}

/**
 * Files worth reading for one package: the row's own subpath entry, the host
 * entry, the browser entry, then the rest of `lib/`. Size and count caps keep
 * one large bundle bounded.
 * @param root Package root.
 * @param manifest Parsed package.json, when readable.
 * @param config Effective scan config.
 * @param moduleName The specifier the row names, so a subpath is read first.
 * @returns Absolute file paths.
 */
export function scanTargets(root, manifest, config = DEFAULT_CONFIG, moduleName = "") {
  const files = [];
  const seen = new Set();
  const add = (file) => {
    if (!file || seen.has(file)) return;
    try {
      const info = statSync(file);
      if (!info.isFile() || info.size > MAX_FILE_BYTES) return;
    } catch {
      return;
    }
    seen.add(file);
    files.push(file);
  };
  const subpath = subpathKey(moduleName);
  if (subpath) {
    const target = exportTarget(manifest?.exports, subpath);
    if (target) add(resolvePath(root, target));
  }
  const main = typeof manifest?.main === "string" ? manifest.main : "index.js";
  add(resolvePath(root, main));
  const clientExport = exportTarget(manifest?.exports, "./client");
  if (clientExport) add(resolvePath(root, clientExport));
  for (const file of libFiles(root, Math.max(1, config.maxScanFiles) * 2)) add(file);
  return files.slice(0, Math.max(1, config.maxScanFiles));
}

/**
 * Extract registration call sites from one file.
 * @param text File contents.
 * @param file Absolute path, reported as its basename.
 * @returns One hit per registration, with kind, name and line.
 */
/**
 * Blanks out comments while keeping every newline in place. Registration calls
 * quoted in documentation, or parked behind a `//`, are not call sites: without
 * this the scanner reports the examples in a package's own comments, and line
 * numbers would drift if the comments were simply cut.
 */
export function stripComments(source) {
  const out = Array.from(source);
  let mode = "code";
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];
    if (mode === "code") {
      if (ch === "/" && next === "/") { out[i] = " "; out[i + 1] = " "; mode = "line"; i += 1; continue; }
      if (ch === "/" && next === "*") { out[i] = " "; out[i + 1] = " "; mode = "block"; i += 1; continue; }
      if (ch === "'") mode = "sq";
      else if (ch === '"') mode = "dq";
      else if (ch === "`") mode = "tpl";
      continue;
    }
    if (mode === "line") {
      if (ch === "\n") mode = "code";
      else out[i] = " ";
      continue;
    }
    if (mode === "block") {
      if (ch === "*" && next === "/") { out[i] = " "; out[i + 1] = " "; mode = "code"; i += 1; continue; }
      if (ch !== "\n") out[i] = " ";
      continue;
    }
    // Inside a literal: keep the text, but do not let a quote in an escape end it.
    // A newline ends the literal too: regex bodies carry quotes, and a mismatch
    // there would otherwise swallow every comment below it.
    if (ch === "\n") { mode = "code"; continue; }
    if (ch === "\\") { i += 1; continue; }
    if ((mode === "sq" && ch === "'") || (mode === "dq" && ch === '"') || (mode === "tpl" && ch === "`")) mode = "code";
  }
  return out.join("");
}

export function extractSurfaces(text, file) {
  const hits = [];
  const label = basename(file);
  for (const { kind, re } of PATTERNS) {
    re.lastIndex = 0;
    let match;
    while ((match = re.exec(text)) !== null) {
      // The line belongs to the captured name, not to the call that opened it.
      const at = match.index + Math.max(0, match[0].indexOf(match[1]));
      hits.push({
        kind,
        name: match[1],
        file: label,
        path: file,
        line: text.slice(0, at).split("\n").length,
      });
      if (hits.length > 600) return hits;
    }
  }
  return hits;
}

function dedupeSurfaces(hits) {
  const byKind = Object.fromEntries(SURFACE_KINDS.map((kind) => [kind, []]));
  const seen = new Set();
  for (const hit of hits) {
    if (!byKind[hit.kind]) continue;
    const key = `${hit.kind}:${hit.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (byKind[hit.kind].length >= MAX_ITEMS_PER_KIND) continue;
    byKind[hit.kind].push(hit);
  }
  for (const kind of SURFACE_KINDS) {
    byKind[kind].sort((left, right) => left.name.localeCompare(right.name));
  }
  return byKind;
}

/**
 * Scan one package, cached by root and main-file mtime.
 * @param moduleName Module specifier from the row.
 * @param config Effective scan config.
 * @param cache Per-request cache map.
 * @param anchors Resolution anchors.
 * @returns A scan record: status, root, counts, hits, error.
 */
export function scanModule(moduleName, config, cache, anchors, force = false) {
  if (!config.scan) return { status: "off", surfaces: dedupeSurfaces([]) };
  // Resolution is the expensive part (createRequire per anchor per row), so the
  // module name is the cache key; the package stamp only guards file reads.
  const moduleHit = cache.get(`module:${moduleName}`);
  if (!force && moduleHit && Date.now() - moduleHit.at < config.cacheTtlMs) return moduleHit.value;

  const root = findPackageRoot(moduleName, anchors);
  if (!root) {
    return { status: "unresolved", surfaces: dedupeSurfaces([]), error: "package not found on disk" };
  }
  const manifest = readManifest(root);
  let stamp = 0;
  try {
    stamp = statSync(join(root, "package.json")).mtimeMs;
  } catch {
    stamp = 0;
  }
  const key = `files:${root}:${stamp}`;
  const cached = cache.get(key);
  if (!force && cached && Date.now() - cached.at < config.cacheTtlMs) return cached.value;

  const files = scanTargets(root, manifest, config, moduleName);
  let budget = config.maxScanBytes;
  const hits = [];
  let bytes = 0;
  let read = 0;
  for (const file of files) {
    if (budget <= 0) break;
    try {
      const info = statSync(file);
      const take = Math.min(info.size, budget);
      const text = readFileSync(file).subarray(0, take).toString("utf8");
      budget -= take;
      bytes += take;
      read += 1;
      hits.push(...extractSurfaces(stripComments(text), file));
    } catch {
      /* one unreadable file does not fail the row */
    }
  }
  const subpath = subpathKey(moduleName);
  const subpathExport = subpath ? exportTarget(manifest?.exports, subpath) : null;
  const subpathTarget = subpathExport ? resolvePath(root, subpathExport) : null;
  const value = {
    status: read > 0 ? "ok" : "empty",
    root,
    subpathTarget,
    version: typeof manifest?.version === "string" ? manifest.version : undefined,
    files: read,
    bytes,
    surfaces: dedupeSurfaces(hits),
  };
  cache.set(key, { at: Date.now(), value });
  cache.set(`module:${moduleName}`, { at: Date.now(), value });
  return value;
}

function metaTitle(meta, fallback) {
  if (!meta || typeof meta !== "object") return fallback;
  for (const key of ["title", "name", "displayName", "label"]) {
    const value = meta[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return fallback;
}

function surfacesOf(scan) {
  const surfaces = scan?.surfaces ?? {};
  const counts = {};
  for (const kind of SURFACE_KINDS) counts[kind] = surfaces[kind]?.length ?? 0;
  return counts;
}

/**
 * Copy the surface arrays so rows that share one cached package scan can be
 * filtered independently. Hit objects themselves are never mutated.
 * @param surfaces Scan surface map.
 * @returns A per-row copy.
 */
function cloneSurfaces(surfaces) {
  const out = {};
  for (const kind of SURFACE_KINDS) out[kind] = [...(surfaces?.[kind] ?? [])];
  return out;
}

function dshVersion() {
  for (const anchor of resolutionAnchors()) {
    try {
      const manifest = JSON.parse(readFileSync(createRequire(anchor).resolve("@deepseek-ai/dsh/package.json"), "utf8"));
      if (typeof manifest.version === "string") return manifest.version;
    } catch {
      /* the installation manifest may not be exported; try the next anchor */
    }
  }
  return undefined;
}

/**
 * Join bundles, their declared rows and the live entries into the payload the
 * browser half renders.
 * @param ctx Plugin context carrying `pluginManager`.
 * @param config Effective scan config.
 * @returns Overview payload.
 */
export async function buildOverview(ctx, config = DEFAULT_CONFIG, options = {}) {
  const manager = ctx.pluginManager;
  if (!manager || typeof manager.listBundles !== "function") {
    throw new Error("pluginManager service is unavailable; DSH 0.2 or newer is required");
  }
  const t0 = Date.now();
  const [bundles, entries] = await Promise.all([
    manager.listBundles(),
    typeof manager.listPlugins === "function" ? manager.listPlugins() : Promise.resolve([]),
  ]);
  const managerMs = Date.now() - t0;
  let presets = [];
  const inventory = ctx.get("pluginInventory");
  if (inventory && typeof inventory.list === "function") {
    try {
      const snapshot = await inventory.list();
      presets = snapshot?.agentPresets ?? [];
    } catch {
      /* an inventory that fails to answer leaves the app layer alone */
    }
  }
  const byEntry = new Map(entries.map((entry) => [String(entry.entryId), entry]));
  const cache = SCAN_CACHE;
  const stale = Date.now() - config.cacheTtlMs * 10;
  for (const [key, value] of cache) {
    if (value.at < stale) cache.delete(key);
  }
  const anchors = resolutionAnchors();
  const totals = {
    bundles: bundles.length,
    rows: 0,
    enabledRows: 0,
    failedRows: 0,
    tool: 0,
    command: 0,
    prompt: 0,
    route: 0,
    slot: 0,
    disabled: 0,
    presets: 0,
  };

  totals.presets = presets.length;
  const packages = bundles.map((bundle) => {
    const rows = (bundle.rows ?? []).map((row) => {
      const live = row.entryId === undefined ? undefined : byEntry.get(String(row.entryId));
      const scan = scanModule(row.moduleName, config, cache, anchors, Boolean(options.force));
      const enabled = live ? Boolean(live.enabled) : Boolean(bundle.enabled);
      const surfaces = cloneSurfaces(scan.surfaces);
      return {
        rowId: row.rowId,
        moduleName: row.moduleName,
        entryId: row.entryId === undefined ? null : String(row.entryId),
        label: metaTitle(row.meta, row.rowId),
        enabled,
        fiberPhase: live?.fiberPhase ?? null,
        diagnostic: live?.diagnostic ?? null,
        scan: {
          status: scan.status,
          root: scan.root ?? null,
          version: scan.version ?? null,
          files: scan.files ?? 0,
          bytes: scan.bytes ?? 0,
          error: scan.error ?? null,
          counts: surfacesOf({ surfaces }),
          surfaces,
        },
        /** Absolute file the row's own subpath resolves to, used for ownership. */
        subpathTarget: scan.subpathTarget ?? null,
      };
    });

    // One package can be mounted as several rows (a bundle service plus its
    // `/tools` subpath). A capability belongs to the row whose own subpath
    // resolves to the file that declares it; only then to the plain entry.
    const owner = new Map();
    rows.forEach((row, index) => {
      for (const kind of SURFACE_KINDS) {
        for (const hit of row.scan.surfaces?.[kind] ?? []) {
          const key = `${kind}:${hit.name}`;
          const score = row.subpathTarget && hit.path === row.subpathTarget ? 10 : subpathKey(row.moduleName) ? 2 : 1;
          const previous = owner.get(key);
          if (!previous || score > previous.score) owner.set(key, { index, score });
        }
      }
    });
    rows.forEach((row, index) => {
      for (const kind of SURFACE_KINDS) {
        row.scan.surfaces[kind] = (row.scan.surfaces[kind] ?? []).filter(
          (hit) => owner.get(`${kind}:${hit.name}`)?.index === index,
        );
      }
      delete row.subpathTarget;
      row.scan.counts = surfacesOf(row.scan);
      totals.rows += 1;
      if (row.enabled) totals.enabledRows += 1;
      if (row.fiberPhase === "failed") totals.failedRows += 1;
      for (const kind of SURFACE_KINDS) {
        if (row.enabled) totals[kind] += row.scan.counts[kind];
        else totals.disabled += row.scan.counts[kind];
      }
    });

    return {
      name: bundle.name,
      version: bundle.version ?? null,
      enabled: Boolean(bundle.enabled),
      installed: Boolean(bundle.installed),
      official: Boolean(bundle.official),
      removable: Boolean(bundle.removable),
      /**
       * Only a profile dependency is the user's to switch: installation-provided
       * bundles feed the app itself, and switching one of their rows off is how
       * a profile stops booting. Built-ins stay visible, read-only.
       */
      managed: Boolean(bundle.installed),
      label: metaTitle(bundle.meta, bundle.name),
      description: typeof bundle.description === "string" ? bundle.description : null,
      overrides: bundle.overrides ?? [],
      rows,
    };
  });
  // Enabled layers first: a disabled bundle is context, not something to act on.
  packages.sort((left, right) => Number(right.enabled) - Number(left.enabled) || left.name.localeCompare(right.name));

  return {
    kind: "dsh-connection-manager/overview",
    generatedAt: new Date().toISOString(),
    host: {
      version: dshVersion() ?? null,
      node: process.version,
      platform: process.platform,
    },
    presets: presets.map((preset) => ({
      id: String(preset.id),
      name: preset.name ?? String(preset.id),
      isDefault: Boolean(preset.isDefault),
      broken: preset.broken ?? null,
      rows: (preset.rows ?? []).map((row) => {
        const scan = scanModule(row.moduleName, config, cache, anchors, Boolean(options.force));
        return {
          entryId: row.entryId === null || row.entryId === undefined ? null : String(row.entryId),
          moduleName: row.moduleName,
          label: metaTitle(row.meta, row.moduleName),
          enabled: row.enabled,
          condition: row.condition ?? null,
          fiberPhase: row.fiberPhase ?? null,
          scan: {
            status: scan.status,
            root: scan.root ?? null,
            files: scan.files ?? 0,
            bytes: scan.bytes ?? 0,
            counts: surfacesOf(scan),
            surfaces: scan.surfaces,
          },
        };
      }),
    })),
    totals,
    timing: { managerMs, scanMs: Date.now() - t0 - managerMs },
    packages,
  };
}

/**
 * Build the route handler.
 * @param ctx Plugin context.
 * @param config Effective scan config.
 * @returns A Node request handler.
 */
export function createHandler(ctx, config) {
  const log = ctx.logger ?? console;

  return async function handle(req, res) {
    try {
      if (!isLoopback(req)) {
        sendJson(res, 403, { ok: false, error: "forbidden" });
        return;
      }
      const url = new URL(String(req.url ?? "/"), "http://localhost");
      const path = url.pathname.slice(ROUTE_PREFIX.length) || "/";

      if (path === "/overview" && req.method === "GET") {
        const overview = await buildOverview(ctx, config);
        sendJson(res, 200, { ok: true, overview });
        return;
      }

      if (path === "/rescan" && req.method === "POST") {
        if (!sameOrigin(req)) {
          sendJson(res, 403, { ok: false, error: "cross-origin" });
          return;
        }
        const overview = await buildOverview(ctx, config, { force: true });
        sendJson(res, 200, { ok: true, overview });
        return;
      }

      if (path === "/toggle" && req.method === "POST") {
        if (!sameOrigin(req)) {
          sendJson(res, 403, { ok: false, error: "cross-origin" });
          return;
        }
        const body = await readJson(req);
        const entryId = String(body.entryId ?? "").trim();
        const enabled = body.enabled === true;
        if (!entryId) {
          sendJson(res, 400, { ok: false, error: "entryId is required" });
          return;
        }
        const entries = typeof ctx.pluginManager.listPlugins === "function"
          ? await ctx.pluginManager.listPlugins()
          : [];
        const known = entries.some((entry) => String(entry.entryId) === entryId);
        if (!known) {
          sendJson(res, 404, { ok: false, error: "unknown entry id" });
          return;
        }
        const bundles = typeof ctx.pluginManager.listBundles === "function"
          ? await ctx.pluginManager.listBundles()
          : [];
        const owner = bundles.find(
          (bundle) => (bundle.rows ?? []).some((row) => row.entryId !== undefined && String(row.entryId) === entryId),
        );
        if (owner && owner.installed !== true) {
          sendJson(res, 403, {
            ok: false,
            error: "built-in row is read-only",
            bundle: owner.name,
          });
          return;
        }
        const result = await ctx.pluginManager.setPluginEnabled(entryId, enabled);
        sendJson(res, 200, { ok: true, result });
        return;
      }

      sendJson(res, 404, { ok: false, error: "not found" });
    } catch (error) {
      log?.warn?.(`[${name}] ${String(error?.stack ?? error)}`);
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) });
    }
  };
}

/**
 * Mount the host half.
 * @param ctx Plugin context.
 * @param rawConfig Row config from cordis.patch.yml.
 */
function apply(ctx, rawConfig = {}) {
  const config = { ...DEFAULT_CONFIG, ...(rawConfig ?? {}) };
  const webServer = ctx.webServer;
  if (!webServer || typeof webServer.register !== "function") {
    (ctx.logger ?? console).warn?.(`[${name}] webServer service unavailable; route not mounted`);
    return;
  }
  let dispose;
  try {
    dispose = webServer.register({
      kind: "prefix",
      // Literal on purpose: the capability scanner only sees literal paths, and
      // this package should show its own route when it inspects itself.
      path: "/plugin-console",
      handler: createHandler(ctx, config),
    });
  } catch (error) {
    (ctx.logger ?? console).warn?.(`[${name}] failed to mount ${ROUTE_PREFIX}: ${String(error)}`);
    return;
  }
  ctx.effect(() => dispose, `${name}: route lifecycle`);

  try {
    const disposeManage = mountManage(ctx, config);
    ctx.effect(() => disposeManage, `${name}: management route lifecycle`);
  } catch (error) {
    (ctx.logger ?? console).warn?.(`[${name}] failed to mount /plugin-manage: ${String(error)}`);
  }

  try {
    const disposeConnections = mountConnections(ctx, { isLoopback, sameOrigin, sendJson });
    if (disposeConnections) ctx.effect(() => disposeConnections, `${name}: connections route lifecycle`);
  } catch (error) {
    (ctx.logger ?? console).warn?.(`[${name}] failed to mount /connections: ${String(error)}`);
  }

  // Warm the scan cache once the app is serving, so the first open of the tab
  // does not pay the cold resolve-and-read pass across every plugin row.
  const warm = setTimeout(() => {
    buildOverview(ctx, config).catch(() => {});
  }, 4000);
  warm.unref?.();
  ctx.effect(() => () => clearTimeout(warm), `${name}: warm-up timer`);
}

export { apply, inject, name, ROUTE_PREFIX, SURFACE_KINDS, PATTERNS };
