import assert from "node:assert/strict";
import test from "node:test";
import { internals } from "../lib/market.js";

const { readCatalog, repoKey, repoSegments, trimText, localized, buildMaps, catalogSource } = internals;

const COMMUNITY = {
  name: "awesome-dsh-plugin",
  categories: {
    ui: { zh: "UI 增强", en: "UI Enhancements" },
    tools: { zh: "工具与能力", en: "Tools" },
  },
  plugins: [
    {
      name: "dsh-living#core",
      npm: "dsh-living",
      url: "https://github.com/AlexisVon/dsh-living/tree/main/packages/core",
      page: "https://awesome-dsh-plugin.com/p/x/",
      category: "ui",
      description: { zh: "按设定活着的 agent 运行时。", en: "A runtime." },
      version: "0.3.17",
      stars: 3,
      downloads: 4564,
    },
    // No npm name: a repository-only entry, useless as an install target.
    { name: "raw", url: "https://github.com/a/b", category: "ui" },
  ],
};

const FORMAT1 = {
  format: 1,
  title: { zh: "内网目录", en: "Internal" },
  metadata: { categories: { tools: { title: { zh: "工具", en: "Tools" } } } },
  plugins: [
    {
      name: "@acme/dsh-lint",
      title: { zh: "提交前检查", en: "Lint gate" },
      description: { zh: "在提交前跑检查。", en: "Runs checks before commit." },
      metadata: { keywords: ["dsh-plugin"], labels: [], sortKeys: {}, category: "tools" },
      homepage: "https://acme.example/lint",
      repository: { url: "https://github.com/acme/dsh-lint" },
      versions: [{ version: "1.4.2", publishTimestamp: 1, source: { type: "npm" }, engines: {} }],
    },
  ],
};

test("the community directory keeps npm names, categories and popularity", () => {
  const { shape, records, categories } = readCatalog(COMMUNITY);
  assert.equal(shape, "community");
  assert.equal(records.length, 1, "a record without an npm name cannot be joined");
  assert.equal(records[0].npm, "dsh-living");
  assert.equal(records[0].categoryTitle.zh, "UI 增强");
  assert.equal(records[0].version, "0.3.17");
  assert.equal(records[0].downloads, 4564);
  assert.equal(records[0].repoGroup, "github.com/alexisvon/dsh-living");
  assert.equal(categories.ui.zh, "UI 增强");
});

test("a format-1 index is read with its localized title and latest version", () => {
  const { shape, records } = readCatalog(FORMAT1);
  assert.equal(shape, "format1");
  assert.equal(records[0].npm, "@acme/dsh-lint");
  assert.equal(records[0].title.zh, "提交前检查");
  assert.equal(records[0].version, "1.4.2");
  assert.equal(records[0].categoryTitle.zh, "工具");
  assert.equal(records[0].page, "https://acme.example/lint");
});

test("a payload without plugins is refused rather than treated as empty", () => {
  assert.throws(() => readCatalog({ plugins: null }), /no plugins array/);
});

test("duplicate npm entries keep the one with more signal", () => {
  const { records } = readCatalog({
    plugins: [
      { npm: "dsh-x", description: { zh: "a" }, version: null, downloads: 1 },
      { npm: "dsh-x", description: { zh: "b" }, version: "1.0.0", downloads: 2 },
    ],
  });
  const map = buildMaps(records).byName;
  assert.equal(map.get("dsh-x").version, "1.0.0");
  assert.equal(map.get("dsh-x").description.zh, "b");
});

test("git and https forms of one repository compare equal", () => {
  assert.equal(repoKey("git+https://github.com/a/b.git#abc"), repoKey("https://github.com/a/b"));
  assert.equal(repoSegments("https://github.com/A/B/tree/main/pkg"), "github.com/a/b");
  assert.equal(repoKey(null), null);
});

test("descriptions are flattened and bounded, and a missing source falls back", () => {
  assert.equal(trimText("a\n  b", 20), "a b");
  assert.equal(trimText("x".repeat(40), 10).length, 10);
  assert.deepEqual(localized({ en: "only" }, 10), { zh: "only", en: "only" });
  assert.equal(localized({}, 10), null);
  assert.equal(catalogSource({}), "https://awesome-dsh-plugin.com/plugins.json");
  assert.equal(catalogSource({ catalog: "/tmp/x.json" }), "/tmp/x.json");
  assert.equal(catalogSource({}, { DSH_PLUGIN_CONSOLE_CATALOG: "https://x/y.json" }), "https://x/y.json");
});

test("a locally installed package is not given the published namesake's facts", async () => {
  const { annotate } = await import("../lib/market.js");
  const { mkdtempSync, writeFileSync, mkdirSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");

  const dir = mkdtempSync(join(tmpdir(), "dsh-market-"));
  const cacheDir = join(dir, ".plugin-console");
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(
    join(cacheDir, "catalog-index.json"),
    JSON.stringify({
      categories: {},
      records: [
        {
          npm: "dsh-plugin-console",
          title: null,
          description: { zh: "别的项目", en: "another project" },
          category: "market",
          categoryTitle: { zh: "插件市场", en: "Markets" },
          stars: 1,
          downloads: 982,
          version: "0.3.2",
          page: "https://example/p/",
          repoKey: null,
          repoGroup: null,
          icon: null,
          author: null,
        },
      ],
    }),
  );
  writeFileSync(join(cacheDir, "catalog-meta.json"), JSON.stringify({ source: "https://x/catalog.json", shape: "community", count: 1, fetchedAt: new Date().toISOString() }));

  const ctx = { get: () => ({ name: "t", dir }), pluginManager: { listBundles: async () => [] } };
  const local = { name: "dsh-plugin-console", version: "0.4.0", source: "file:/tmp/dsh-plugin-console-0.4.0.tgz" };
  const published = { name: "dsh-plugin-console", version: "0.3.2", source: "dsh-plugin-console@0.3.2" };
  const packages = [local, published];
  annotate(ctx, { catalog: "https://x/catalog.json" }, packages);

  assert.equal(packages[0].market.namesake, true);
  assert.equal(packages[0].market.description, undefined, "no borrowed description");
  assert.equal(packages[0].market.stars, undefined, "no borrowed stars");
  assert.equal(packages[1].market.namesake, false);
  assert.equal(packages[1].market.description.zh, "别的项目");
});
