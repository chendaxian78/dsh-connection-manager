import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ZH_SEED, mcpFallback, mcpHint, readZhOverrides, zhDictionary } from "../lib/zh-seed.js";

function profileWith(file, body) {
  const dir = mkdtempSync(join(tmpdir(), "dsh-zh-"));
  mkdirSync(join(dir, ".plugin-console"), { recursive: true });
  writeFileSync(join(dir, ".plugin-console", file), body, "utf8");
  return { dir };
}

test("seed covers the market plugins seen in the wild", () => {
  for (const name of ["dshmarket", "dsh-better-sidebar", "dsh-context", "dsh-cost-meter", "dsh-pet", "dsh-prompt-forge-plus"]) {
    assert.match(ZH_SEED[name], /[\u3400-\u9fff]/, `${name} should have a Chinese seed`);
  }
});

test("no profile means no overrides", () => {
  assert.deepEqual(readZhOverrides(null), {});
});

test("override file wins over the seed", () => {
  const profile = profileWith("zh.json", JSON.stringify({ dshpet: "忽略", "dsh-pet": "自定义中文简介" }));
  const dict = zhDictionary(profile);
  assert.equal(dict["dsh-pet"], "自定义中文简介");
  assert.match(dict["dshmarket"], /[\u3400-\u9fff]/);
  rmSync(profile.dir, { recursive: true, force: true });
});

test("broken override file degrades to the seed", () => {
  const profile = profileWith("zh.json", "{not json");
  assert.deepEqual(readZhOverrides(profile), {});
  assert.match(zhDictionary(profile)["dshmarket"], /[\u3400-\u9fff]/);
  rmSync(profile.dir, { recursive: true, force: true });
});
test("mcp hints cover the official servers and stay null for unknown ones", () => {
  assert.match(mcpHint("fs-notes", "npx", ["-y", "@modelcontextprotocol/server-filesystem", "/tmp/notes"]), /文件/);
  assert.match(mcpHint("github", "npx", ["-y", "@modelcontextprotocol/server-github"]), /GitHub/);
  assert.match(mcpHint("search", "npx", ["-y", "@modelcontextprotocol/server-brave-search"]), /搜索/);
  assert.equal(mcpHint("team-wiki", null, []), null);
  assert.equal(mcpHint("", "node", ["custom.js"]), null);
});


test("mcp fallback is Chinese for every transport shape", () => {
  assert.match(mcpFallback("stdio"), /本机 MCP/);
  assert.match(mcpFallback("streamable-http"), /远程 MCP/);
  assert.match(mcpFallback("sse"), /远程 MCP/);
  assert.equal(mcpFallback(null), "由插件注册的 MCP 服务。");
  assert.match(mcpFallback(undefined), /MCP/);
});
