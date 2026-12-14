import assert from "node:assert/strict";
import test from "node:test";

import { matchSections, scoreName, searchIndex } from "../lib/search.js";

const index = [
  { type: "plugins", scope: "user", id: "dsh-market-autogroup", name: "dsh-market-autogroup", enabled: true, description: "启动时自动把已装插件归入 dsh-market 分组。" },
  { type: "builtin", scope: "system", id: "@deepseek-ai/dsh-base", name: "@deepseek-ai/dsh-base", enabled: true, description: "DSH shared core." },
  { type: "skills", scope: "user", id: "demo-notes", name: "demo-notes", enabled: true, description: "把会话里的决定整理成可交付的会议纪要。" },
  { type: "mcp", scope: "user", id: "fs-notes", name: "fs-notes", enabled: false, description: "Local notes server." },
  { type: "agents", scope: "system", id: "minimal", name: "minimal", enabled: false, description: "Minimal preset." },
];

test("name hits rank exact, prefix and substring", () => {
  assert.equal(scoreName("demo-notes", index[2]), 100);
  assert.ok(scoreName("demo", index[2]) > 80);
  assert.ok(scoreName("notes", index[2]) > 60);
  assert.equal(scoreName("nothing-here", index[2]), 0);
});

test("descriptions are searchable when the query is long enough", () => {
  assert.ok(scoreName("market 分组", index[0]) > 0);
  assert.equal(scoreName("会", index[2]), 0);
  assert.equal(scoreName("技能", index[0]), 0);
});

test("section words map to the right destination", () => {
  assert.deepEqual(matchSections("技能")[0].target, { scope: "user", view: "skills" });
  assert.equal(matchSections("内置")[0].id, "system/builtin");
  assert.equal(matchSections("MCP")[0].id, "mcp");
  assert.equal(matchSections("智能体")[0].id, "agents");
});

test("a sentence still finds its section", () => {
  assert.equal(matchSections("我想管技能")[0].id, "skills");
  assert.equal(matchSections("系统自带的插件")[0].id, "system/builtin");
});

test("searchIndex caps results and keeps the best hit first", () => {
  const result = searchIndex(index, "notes", 2);
  assert.equal(result.total, 2);
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].name, "fs-notes");
  assert.equal(result.query, "notes");
});

test("empty query returns nothing but stays well formed", () => {
  const result = searchIndex(index, "   ");
  assert.deepEqual(result.items, []);
  assert.deepEqual(result.sections, []);
});