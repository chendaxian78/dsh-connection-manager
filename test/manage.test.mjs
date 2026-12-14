import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  buildBuiltinOverview,
  buildManageOverview,
  builtinToggleGuard,
  createSnapshot,
  listSnapshots,
  restoreSnapshot,
} from "../lib/manage.js";

function profileFixture() {
  const dir = mkdtempSync(join(tmpdir(), "dsh-manage-"));
  writeFileSync(join(dir, "package.json"), '{"name":"p","private":true}\n');
  writeFileSync(join(dir, "cordis.patch.yml"), "- insert: []\n");
  return dir;
}

function contextFor(dir, bundles, entries) {
  const profile = { name: "test", dir };
  return {
    get: (name) => (name === "profileContext" ? profile : undefined),
    pluginManager: {
      listBundles: async () => bundles,
      listPlugins: async () => entries,
    },
  };
}

test("buildManageOverview maps rows, health and size onto bundles", async () => {
  const dir = profileFixture();
  const pkgDir = join(dir, "node_modules", "demo-plugin");
  mkdirSync(pkgDir, { recursive: true });
  writeFileSync(
    join(pkgDir, "package.json"),
    JSON.stringify({
      name: "demo-plugin",
      version: "1.2.3",
      dependencies: { left: "1", right: "2" },
      scripts: { postinstall: "node x.js" },
    }),
  );
  writeFileSync(join(pkgDir, "index.js"), "export const x = 1;\n");

  const ctx = contextFor(
    dir,
    [
      {
        name: "demo-plugin",
        version: "1.2.3",
        official: false,
        installed: true,
        enabled: true,
        removable: true,
        availability: "profile",
        update: "registry",
        source: "demo-plugin@1.2.3",
        rows: [
          { rowId: "demo", moduleName: "demo-plugin", entryId: "include:demo" },
          { rowId: "demo-extra", moduleName: "demo-plugin/extra" },
        ],
        overrides: ["built-in-row"],
      },
    ],
    [
      { entryId: "include:demo", enabled: false, fiberPhase: "disabled" },
    ],
  );

  const overview = await buildManageOverview(ctx);
  assert.equal(overview.totals.bundles, 1);
  assert.equal(overview.totals.disabled, 0);
  assert.equal(overview.totals.rows, 2);
  assert.equal(overview.packages[0].manifest.dependencyCount, 2);
  assert.deepEqual(overview.packages[0].manifest.installScripts, ["postinstall"]);
  assert.equal(overview.packages[0].rows[0].enabled, false);
  assert.equal(overview.packages[0].rows[0].fiberPhase, "disabled");
  assert.equal(overview.packages[0].rows[1].enabled, null);
  assert.equal(overview.packages[0].health.off, 1);
  assert.equal(overview.packages[0].health.unloaded, 1);
  assert.deepEqual(overview.packages[0].overrides, ["built-in-row"]);
  assert.ok(overview.packages[0].size.bytes > 0);
  rmSync(dir, { recursive: true, force: true });
});

test("a row id declared by two bundles is reported on both", async () => {
  const dir = profileFixture();
  const bundles = ["alpha-plugin", "beta-plugin"].map((name) => ({
    name,
    enabled: true,
    installed: true,
    rows: [{ rowId: "shared-row", moduleName: name }],
    overrides: [],
  }));
  const overview = await buildManageOverview(contextFor(dir, bundles, []));
  assert.deepEqual(overview.packages[0].rows[0].sharedWith, ["beta-plugin"]);
  assert.deepEqual(overview.packages[1].rows[0].sharedWith, ["alpha-plugin"]);
  rmSync(dir, { recursive: true, force: true });
});

test("snapshots copy the control files and restore them", () => {
  const dir = profileFixture();
  const ctx = contextFor(dir, [], []);
  const record = createSnapshot(ctx, "before-uninstall-demo");
  assert.match(record.id, /before-uninstall-demo$/);
  assert.deepEqual(record.files.sort(), ["cordis.patch.yml", "package.json"]);
  assert.equal(listSnapshots(ctx).length, 1);

  writeFileSync(join(dir, "package.json"), '{"name":"mutated"}\n');
  const restored = restoreSnapshot(ctx, record.id);
  assert.equal(restored.needsRestart, true);
  assert.match(readFileSync(join(dir, "package.json"), "utf8"), /"name":"p"/);
  assert.equal(restoreSnapshot(ctx, "../escape"), null);
  assert.equal(restoreSnapshot(ctx, "missing"), null);
  rmSync(dir, { recursive: true, force: true });
});

test("built-in bundles are held out of the list but counted", async () => {
  const dir = profileFixture();
  const overview = await buildManageOverview(
    contextFor(
      dir,
      [
        { name: "user-plugin", enabled: true, installed: true, rows: [{ rowId: "u", moduleName: "user-plugin" }], overrides: [] },
        { name: "@deepseek-ai/dsh-base", enabled: true, installed: false, official: true, rows: [{ rowId: "b1" }, { rowId: "b2" }], overrides: [] },
        { name: "@deepseek-ai/dsh-web-app", enabled: true, installed: false, official: true, rows: [{ rowId: "w1" }], overrides: [] },
      ],
      [],
    ),
  );
  assert.deepEqual(overview.packages.map((pkg) => pkg.name), ["user-plugin"]);
  assert.equal(overview.totals.bundles, 1);
  assert.equal(overview.totals.hidden, 2);
  assert.equal(overview.totals.hiddenRows, 3);
  rmSync(dir, { recursive: true, force: true });
});

test("an unreadable bundle manifest still lists, marked without facts", async () => {
  const dir = profileFixture();
  const overview = await buildManageOverview(
    contextFor(dir, [{ name: "ghost-plugin", enabled: true, installed: true, availability: "missing", rows: [], overrides: [] }], []),
  );
  const ghost = overview.packages[0];
  assert.equal(ghost.manifest, null);
  assert.equal(ghost.health.missing, true);
  assert.equal(overview.totals.missing, 1);
  rmSync(dir, { recursive: true, force: true });
});

test("built-ins have their own catalogue: installed packages are excluded", async () => {
  const dir = profileFixture();
  const ctx = contextFor(
    dir,
    [
      { name: "mine", installed: true, enabled: true, rows: [{ rowId: "mine" }] },
      { name: "@deepseek-ai/dsh-base", installed: false, enabled: true, optional: false, rows: [{ rowId: "loader" }, { rowId: "slots" }] },
      { name: "@deepseek-ai/dsh-extra-app", installed: false, enabled: false, optional: true, rows: [{ rowId: "extra" }] },
    ],
    [],
  );

  const catalogue = await buildBuiltinOverview(ctx);
  assert.deepEqual(catalogue.packages.map((pkg) => pkg.name), [
    "@deepseek-ai/dsh-base",
    "@deepseek-ai/dsh-extra-app",
  ]);
  assert.equal(catalogue.totals.bundles, 2);
  assert.equal(catalogue.totals.core, 1);
  assert.equal(catalogue.totals.optional, 1);
  assert.equal(catalogue.totals.disabled, 1);
  assert.equal(catalogue.totals.rows, 3);
  assert.equal(catalogue.packages[0].core, true);
  assert.equal(catalogue.packages[1].optional, true);
});

test("switching a built-in needs the built-in page, an acknowledgement and, for core bundles, the typed name", () => {
  const core = { name: "@deepseek-ai/dsh-base", optional: false };
  const optional = { name: "@deepseek-ai/dsh-extra-app", optional: true };

  // Anything coming from the ordinary management list stays refused.
  assert.equal(builtinToggleGuard(core, { enabled: false }).status, 403);
  assert.equal(builtinToggleGuard(core, { scope: "built-in", enabled: false }).status, 403);
  assert.equal(builtinToggleGuard(core, { scope: "built-in", acknowledge: true }).status, 400);
  assert.equal(builtinToggleGuard(core, { scope: "built-in", acknowledge: true, typed: "dsh-base" }).status, 400);

  // An optional bundle needs no typing; a core one does.
  assert.equal(builtinToggleGuard(optional, { scope: "built-in", acknowledge: true }), null);
  assert.equal(
    builtinToggleGuard(core, { scope: "built-in", acknowledge: true, typed: "@deepseek-ai/dsh-base" }),
    null,
  );
});
