/**
 * The DSH market catalog, read for display only.
 *
 * Two shapes are in the wild and both are accepted:
 *
 * 1. The community directory at `awesome-dsh-plugin.com/plugins.json`: roughly
 *    15k entries, each with `npm`, a bilingual `description`, a `category` id,
 *    `stars`, `downloads`, a `page` and, when published, a `version`.
 * 2. A format-1 index (`@deepseek-ai/dsh-plugin-market-index`): `format: 1`,
 *    `metadata.categories`, and plugins carrying localized `title`, `icon`,
 *    `repository` and a `versions` list.
 *
 * Nothing here installs, updates or writes anything: the catalog only says how
 * a plugin should be titled and described, and which category it belongs to.
 * The management half still does all the changing.
 *
 * A 22 MB catalog must not be re-read on every page load, so the normalized
 * index is cached on disk inside the profile and reused for a day. Only the
 * handful of fields the cards need survive normalization.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";

/** The community directory every DSH market build reads. */
const DEFAULT_CATALOG = "https://awesome-dsh-plugin.com/plugins.json";
/** Where the normalized index lives, relative to the profile directory. */
const CACHE_DIR = ".plugin-console";
const INDEX_FILE = "catalog-index.json";
const META_FILE = "catalog-meta.json";
/** The catalog is regenerated daily; one day of staleness is the design. */
const CATALOG_TTL_MS = 24 * 60 * 60 * 1000;
/** A payload this large is not a catalog we should try to parse. */
const MAX_CATALOG_BYTES = 96 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 45_000;
/** Description budgets: a card shows one line, the list never shows two. */
const ZH_DESC = 140;
const EN_DESC = 200;

/** In-memory view of the disk cache; one profile per process in practice. */
const MEMORY = new Map();

function profileOf(ctx) {
  const profile = ctx.get?.("profileContext") ?? ctx.pluginManager?.profile ?? null;
  return profile && typeof profile.dir === "string" ? profile : null;
}

/** Where the catalog comes from: row config, then env, then the public one. */
function catalogSource(config, env = process.env) {
  const configured = typeof config?.catalog === "string" ? config.catalog.trim() : "";
  if (configured !== "") return configured;
  const fromEnv = typeof env.DSH_PLUGIN_CONSOLE_CATALOG === "string" ? env.DSH_PLUGIN_CONSOLE_CATALOG.trim() : "";
  return fromEnv !== "" ? fromEnv : DEFAULT_CATALOG;
}

function cachePaths(ctx) {
  const profile = profileOf(ctx);
  if (!profile) return null;
  const dir = join(profile.dir, CACHE_DIR);
  return { dir, index: join(dir, INDEX_FILE), meta: join(dir, META_FILE) };
}

/** One line, bounded: cards are single-line and a catalog description is long. */
function trimText(text, budget) {
  const value = typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "";
  return value.length > budget ? `${value.slice(0, budget - 1)}…` : value;
}

/** A bilingual field: the catalog uses `{zh,en}`, format 1 the same, npm a string. */
function localized(value, budget) {
  if (typeof value === "string") {
    const text = trimText(value, budget);
    return text === "" ? null : { zh: text, en: text };
  }
  if (!value || typeof value !== "object") return null;
  const zh = trimText(value.zh ?? value["zh-CN"] ?? "", budget);
  const en = trimText(value.en ?? value["en-US"] ?? "", EN_DESC);
  if (zh === "" && en === "") return null;
  return { zh: zh || en, en: en || zh };
}

/** `git+https://github.com/o/r.git#sha` and `https://github.com/o/r` compare equal. */
function repoKey(url) {
  const text = String(url ?? "").trim();
  if (text === "") return null;
  return text
    .replace(/^git\+/, "")
    .replace(/#.*$/, "")
    .replace(/\.git$/, "")
    .replace(/\/tree\/.*$/, "")
    .replace(/\/+$/, "")
    .toLowerCase();
}

/** The owner/repo pair a repository page points at, for prefix matching. */
function repoSegments(url) {
  const key = repoKey(url);
  if (!key) return null;
  try {
    const parsed = new URL(key);
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return null;
    return `${parsed.host}/${parts[0]}/${parts[1]}`.toLowerCase();
  } catch {
    return null;
  }
}

/** Trim a raw record from either shape into what a card can show. */
function normalizeRecord(raw, categories, shape) {
  if (!raw || typeof raw !== "object") return null;
  const npm = shape === "format1" ? raw.name : raw.npm;
  if (typeof npm !== "string" || npm.trim() === "") return null;
  const name = npm.trim();
  const titleText = shape === "format1" ? raw.title : null;
  const description = localized(raw.description, ZH_DESC);
  const category = typeof raw.category === "string" ? raw.category : raw.metadata?.category;
  const categoryTitle = category ? categories[category] ?? null : null;
  const stars = Number.isFinite(raw.stars) ? raw.stars : null;
  const downloads = Number.isFinite(raw.downloads) ? raw.downloads : null;
  const version = shape === "format1" ? raw.versions?.[0]?.version ?? null : raw.version ?? null;
  const page = typeof raw.page === "string" ? raw.page : raw.homepage ?? null;
  const repo = shape === "format1" ? raw.repository?.url ?? null : raw.url ?? null;
  const icon = typeof raw.icon === "string" && raw.icon.length <= 400 ? raw.icon : null;
  const author = typeof raw.author === "string" ? raw.author : raw.owner ?? null;
  return {
    npm: name,
    title: titleText ? localized(titleText, 80) : null,
    description,
    category: typeof category === "string" ? category : null,
    categoryTitle,
    stars,
    downloads,
    version: typeof version === "string" ? version : null,
    page,
    repoKey: repoKey(repo),
    repoGroup: repoSegments(repo),
    icon,
    author,
  };
}

/**
 * Read one catalog payload of either shape.
 * @param payload Parsed JSON.
 * @returns `{ shape, records }`; records keep both npm and repository keys.
 */
function readCatalog(payload) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.plugins)) {
    throw new Error("catalog has no plugins array");
  }
  const shape = payload.format === 1 ? "format1" : "community";
  const categories = {};
  const declared = payload.categories ?? payload.metadata?.categories ?? {};
  for (const [id, value] of Object.entries(declared)) {
    const title = localized(value?.title ?? value, 80);
    if (title) categories[id] = title;
  }
  const records = [];
  for (const raw of payload.plugins) {
    const record = normalizeRecord(raw, categories, shape);
    if (record) records.push(record);
  }
  return { shape, records, categories };
}

/** A record wins over its duplicates when it carries more signal. */
function betterRecord(next, previous) {
  if (!previous) return next;
  const score = (record) => (record.version ? 2 : 0) + (record.downloads ?? 0) / 1000 + (record.description ? 1 : 0);
  return score(next) > score(previous) ? next : previous;
}

/** name → record, plus repoGroup → record, for installed plugins to join on. */
function buildMaps(records) {
  const byName = new Map();
  const byRepo = new Map();
  for (const record of records) {
    const key = record.npm.toLowerCase();
    byName.set(key, betterRecord(record, byName.get(key)));
    if (record.repoGroup) byRepo.set(record.repoGroup, betterRecord(record, byRepo.get(record.repoGroup)));
  }
  return { byName, byRepo };
}

function readJsonFile(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** Status object every caller sees; `ready` is the only state that annotates. */
function stateOf(entry) {
  return entry
    ? {
        status: entry.status,
        source: entry.source,
        shape: entry.shape,
        count: entry.count,
        fetchedAt: entry.fetchedAt,
        error: entry.error ?? null,
        loading: entry.status === "loading",
      }
    : { status: "absent", source: null, shape: null, count: 0, fetchedAt: null, error: null, loading: false };
}

/** In-memory entry for a profile, from disk when this is the first call. */
function memoryFor(ctx, source) {
  const profile = profileOf(ctx);
  const key = `${profile?.dir ?? "no-profile"}|${source}`;
  const existing = MEMORY.get(key);
  if (existing) return existing;

  const paths = cachePaths(ctx);
  if (!paths) return null;
  const meta = readJsonFile(paths.meta);
  const index = readJsonFile(paths.index);
  if (!meta || !index || meta.source !== source || !Array.isArray(index.records)) {
    return null;
  }
  const fresh = typeof meta.fetchedAt === "string" && Date.now() - Date.parse(meta.fetchedAt) < CATALOG_TTL_MS;
  const entry = {
    status: fresh ? "ready" : "stale",
    source,
    shape: meta.shape ?? "community",
    count: index.records.length,
    fetchedAt: meta.fetchedAt ?? null,
    error: null,
    categories: index.categories ?? {},
    maps: buildMaps(index.records),
  };
  MEMORY.set(key, entry);
  return entry;
}

/** Persist a normalized index; a write failure costs speed, never correctness. */
function writeCache(ctx, entry) {
  const paths = cachePaths(ctx);
  if (!paths) return;
  try {
    mkdirSync(paths.dir, { recursive: true });
    const records = [];
    for (const record of entry.maps.byName.values()) records.push(record);
    writeFileSync(paths.index, `${JSON.stringify({ categories: entry.categories, records })}\n`);
    writeFileSync(
      paths.meta,
      `${JSON.stringify({ source: entry.source, shape: entry.shape, count: records.length, fetchedAt: entry.fetchedAt })}\n`,
    );
  } catch {
    /* a read-only profile still works, just slower */
  }
}

async function readSource(source) {
  if (/^https?:/i.test(source)) {
    const response = await fetch(source, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { accept: "application/json" },
    });
    if (!response.ok) throw new Error(`catalog HTTP ${response.status}`);
    const text = await response.text();
    if (text.length > MAX_CATALOG_BYTES) throw new Error("catalog larger than the size limit");
    return JSON.parse(text);
  }
  if (!isAbsolute(source)) throw new Error("catalog path must be absolute");
  const size = statSync(source).size;
  if (size > MAX_CATALOG_BYTES) throw new Error("catalog larger than the size limit");
  return JSON.parse(readFileSync(source, "utf8"));
}

/**
 * Load (or reuse) the catalog.
 * @param ctx Plugin context.
 * @param config Row config; `catalog` overrides the source, `catalogTtlMs` the staleness.
 * @param options `force` re-downloads even when the cache is fresh.
 * @returns The status object; `ready` means {@link annotate} can run.
 */
export async function ensureCatalog(ctx, config, options = {}) {
  const source = catalogSource(config);
  const profile = profileOf(ctx);
  const key = `${profile?.dir ?? "no-profile"}|${source}`;
  let entry = options.force ? null : memoryFor(ctx, source);
  const ttl = Number.isFinite(config?.catalogTtlMs) ? config.catalogTtlMs : CATALOG_TTL_MS;
  if (entry && entry.status === "ready" && entry.fetchedAt) {
    const age = Date.now() - Date.parse(entry.fetchedAt);
    if (Number.isFinite(age) && age > ttl) entry.status = "stale";
  }
  if (entry && (entry.status === "ready" || (entry.status === "stale" && !options.force))) {
    // A stale index is still far better than an empty card: serve it and let a
    // later refresh replace it.
    return stateOf(entry);
  }

  entry = { status: "loading", source, shape: null, count: 0, fetchedAt: null, error: null, categories: {}, maps: null };
  MEMORY.set(key, entry);
  try {
    const payload = await readSource(source);
    const { shape, records, categories } = readCatalog(payload);
    const loaded = {
      status: "ready",
      source,
      shape,
      count: records.length,
      fetchedAt: new Date().toISOString(),
      error: null,
      categories,
      maps: buildMaps(records),
    };
    MEMORY.set(key, loaded);
    writeCache(ctx, loaded);
    return stateOf(loaded);
  } catch (error) {
    entry.status = "unavailable";
    entry.error = String(error?.message ?? error);
    return stateOf(entry);
  }
}

/** The catalog status without touching the network. */
export function catalogStatus(ctx, config) {
  return stateOf(memoryFor(ctx, catalogSource(config)));
}

/**
 * Attach market facts to the installed packages.
 *
 * Join order: npm name first (the catalog's own normal form), then the
 * repository group, which is how a git-installed plugin still finds its entry.
 * @param ctx Plugin context.
 * @param config Row config.
 * @param packages Management rows, mutated in place.
 * @returns How many rows found an entry and the status object.
 */
export function annotate(ctx, config, packages) {
  const source = catalogSource(config);
  const entry = memoryFor(ctx, source);
  const state = stateOf(entry);
  if (!entry?.maps || (entry.status !== "ready" && entry.status !== "stale")) {
    return { matched: 0, market: state };
  }
  let matched = 0;
  for (const pkg of packages) {
    const byName = entry.maps.byName.get(String(pkg.name).toLowerCase());
    const byRepo = byName ?? (pkg.source ? entry.maps.byRepo.get(repoKey(pkg.source)) : undefined);
    const record = byName ?? byRepo ?? null;
    if (!record) continue;
    // A profile-local install (tarball, link, workspace) carries this package's
    // own name but not the published package's identity: the catalog entry for
    // the same name is a namesake, not this build. Say so and stop there, so a
    // card never shows another project's description and stars as its own.
    const local = /^(file:|link:|workspace:)/.test(String(pkg.source ?? ""));
    if (local) {
      // Same-name catalog entry: never borrow its icon or stars, but its Chinese
      // description is the only translation available for a local build.
      pkg.market = {
        namesake: true,
        version: record.version,
        page: record.page,
        zhDescription: record.description?.zh ?? null,
      };
      matched += 1;
      continue;
    }
    matched += 1;
    pkg.market = {
      namesake: false,
      title: record.title,
      description: record.description,
      icon: record.icon ?? null,
      category: record.category,
      categoryTitle: record.categoryTitle,
      stars: record.stars,
      downloads: record.downloads,
      version: record.version,
      page: record.page,
      author: record.author,
      /** The catalog knows a version newer than what this profile has. */
      ahead: Boolean(record.version && pkg.version && record.version !== pkg.version),
    };
  }
  return { matched, market: state };
}

/**
 * Same-category neighbours from the catalog, best first.
 * Category is a better "similar" signal than name words: it is curated.
 * @param ctx Plugin context.
 * @param config Row config.
 * @param name Installed package name.
 * @param installed Names already present, marked rather than hidden.
 * @param limit How many to return.
 * @returns Records, or an empty list when the catalog is not ready.
 */
export function similarFromCatalog(ctx, config, name, installed, limit = 8) {
  const entry = memoryFor(ctx, catalogSource(config));
  if (!entry?.maps || (entry.status !== "ready" && entry.status !== "stale")) return [];
  const self = entry.maps.byName.get(String(name).toLowerCase());
  if (!self?.category) return [];
  const categoryTitle = self.categoryTitle;
  const others = [];
  for (const [npm, record] of entry.maps.byName) {
    if (npm === String(name).toLowerCase()) continue;
    if (record.category !== self.category) continue;
    if (!record.version && !record.description) continue;
    others.push({ ...record, installed: installed.has(record.npm), categoryTitle });
  }
  others.sort((left, right) => (right.downloads ?? 0) - (left.downloads ?? 0) || (right.stars ?? 0) - (left.stars ?? 0));
  return others.slice(0, limit);
}

/** Test seam: the normalizers, without touching disk or network. */
export const internals = { readCatalog, normalizeRecord, repoKey, repoSegments, trimText, localized, buildMaps, catalogSource };

export { DEFAULT_CATALOG, CATALOG_TTL_MS, CACHE_DIR };
