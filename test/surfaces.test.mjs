import test from "node:test";
import assert from "node:assert/strict";

import {
  exportTarget,
  extractSurfaces,
  packageNameOf,
  scanTargets,
  stripComments,
  subpathKey,
} from "../lib/index.js";

test("packageNameOf keeps scopes and strips subpaths", () => {
  assert.equal(packageNameOf("@deepseek-ai/dsh-tool-web"), "@deepseek-ai/dsh-tool-web");
  assert.equal(packageNameOf("@deepseek-ai/dsh-tool-web/tools"), "@deepseek-ai/dsh-tool-web");
  assert.equal(packageNameOf("dsh-market/dist/index.js"), "dsh-market");
  assert.equal(packageNameOf("/abs/local/plugin"), "/abs/local/plugin");
  assert.equal(packageNameOf(""), "");
});

test("stripComments drops calls quoted in comments but keeps line numbers", () => {
  const source = [
    "// defineTool({ name: 'ghost_tool' })",
    "/* ctx.commands.register({ name: 'ghost_command' }) */",
    "export const name = 'http://real.example';",
    "const real = defineTool({ name: 'real_tool', description: 'x' });",
  ].join("\n");
  const stripped = stripComments(source);
  assert.equal(stripped.split("\n").length, source.split("\n").length);
  const hits = extractSurfaces(stripped, "/pkg/index.js");
  assert.deepEqual(hits.map((hit) => hit.name), ["real_tool"]);
  assert.equal(hits[0].line, 4);
});

test("subpathKey names the exports key a row addresses", () => {
  assert.equal(subpathKey("@deepseek-ai/dsh-plugin-manager/tools"), "./tools");
  assert.equal(subpathKey("dsh-market/dist/index.js"), "./dist/index.js");
  assert.equal(subpathKey("@deepseek-ai/dsh-base"), null);
  assert.equal(subpathKey("/abs/plugin"), null);
});

test("exportTarget reads the string and conditional forms", () => {
  assert.equal(exportTarget("./a.js", "."), "./a.js");
  assert.equal(exportTarget({ ".": "./a.js", "./client": "./lib/client.js" }, "./client"), "./lib/client.js");
  assert.equal(
    exportTarget({ "./client": { types: "./x.d.ts", default: "./lib/client.js" } }, "./client"),
    "./lib/client.js",
  );
  assert.equal(exportTarget({ ".": "./a.js" }, "./client"), null);
  assert.equal(exportTarget(undefined, "./client"), null);
});

test("extractSurfaces finds the five registration kinds with file and line", () => {
  const code = [
    "const tool = defineTool({",
    '  name: "web_search",',
    "  description: 'search',",
    "});",
    "ctx.tools.register(tool);",
    "ctx.commands.register({",
    "  definitionId: CommandDefinitionId('x'),",
    '  name: "compact",',
    "  handler,",
    "});",
    "ctx.systemPrompt.section({",
    '  name: "workspace-rules",',
    "  order: 10,",
    "});",
    "webServer.register({ kind: 'prefix', path: '/plugin-console', handler });",
    "ctx.slots.register({ name: 'plugins.tab', id: 'surface' }, render);",
  ].join("\n");

  const hits = extractSurfaces(code, "/pkg/lib/index.js");
  const byKind = Object.fromEntries(
    ["tool", "command", "prompt", "route", "slot"].map((kind) => [
      kind,
      hits.filter((hit) => hit.kind === kind).map((hit) => hit.name),
    ]),
  );

  assert.deepEqual(byKind.tool, ["web_search"]);
  assert.deepEqual(byKind.command, ["compact"]);
  assert.deepEqual(byKind.prompt, ["workspace-rules"]);
  assert.deepEqual(byKind.route, ["/plugin-console"]);
  assert.deepEqual(byKind.slot, ["plugins.tab"]);
  assert.equal(hits.find((hit) => hit.kind === "tool").file, "index.js");
  assert.equal(hits.find((hit) => hit.kind === "tool").line, 2);
});

test("extractSurfaces ignores unrelated name fields", () => {
  const hits = extractSurfaces("const menu = { name: 'settings' }; ctx.tools.list();", "/x.js");
  assert.deepEqual(hits, []);
});

test("scanTargets prefers the main entry and the client export", () => {
  const files = scanTargets(
    new URL("./fixtures/pkg", import.meta.url).pathname,
    {
      main: "lib/index.js",
      exports: { ".": "./lib/index.js", "./client": "./lib/client.js" },
    },
    { maxScanFiles: 10, maxScanBytes: 1_000_000 },
  );
  // Fixture files are tiny; both entries exist and are deduplicated by path.
  assert.equal(new Set(files).size, files.length);
  assert.ok(files.some((file) => file.endsWith("/lib/index.js")));
  assert.ok(files.some((file) => file.endsWith("/lib/client.js")));
});
