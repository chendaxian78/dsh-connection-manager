import test from "node:test";
import assert from "node:assert/strict";
import { parseFrontmatter, listMcp, listAgents } from "../lib/connections.js";

test("frontmatter: inline fields and a folded description", () => {
  const text = `---\nname: demo-notes\ndescription: >\n  summarize decisions\n  and owners\nwhen_to_use: when a meeting ends\nicon: https://example/icon.png\n---\nbody`;
  const meta = parseFrontmatter(text);
  assert.equal(meta.name, "demo-notes");
  assert.equal(meta.description, "summarize decisions and owners");
  assert.equal(meta.when_to_use, "when a meeting ends");
  assert.equal(meta.icon, "https://example/icon.png");
});

test("frontmatter: absent or unterminated returns null", () => {
  assert.equal(parseFrontmatter("# plain markdown"), null);
  assert.equal(parseFrontmatter("---\nname: broken\n"), null);
});

test("mcp: settings entries join live status, disabled wins when unmounted", async () => {
  const ctx = {
    get(key) {
      if (key === "settings") {
        return {
          describe: async () => [
            {
              ns: "mcp-manager",
              revision: 3,
              value: {
                servers: {
                  notes: { transport: "stdio", command: "npx", args: ["server"], enabled: false, icon: "https://example/notes.png" },
                  wiki: { transport: "streamable-http", url: "https://wiki.example/mcp", enabled: true },
                },
              },
              base: {
                servers: {
                  wiki: { transport: "streamable-http", url: "https://wiki.example/mcp", enabled: true },
                },
              },
              user: {
                servers: {
                  notes: { transport: "stdio", command: "npx", args: ["server"], enabled: false, icon: "https://example/notes.png" },
                },
              },
            },
          ],
        };
      }
      if (key === "mcpManager") {
        return { list: () => [{ name: "wiki", configured: true, status: { state: "connected", toolCount: 4 } }] };
      }
      return null;
    },
  };
  const items = await listMcp(ctx);
  assert.equal(items.length, 2);
  const notes = items.find((item) => item.name === "notes");
  assert.equal(notes.enabled, false);
  assert.equal(notes.status, "disabled");
  assert.equal(notes.scope, "user");
  assert.equal(notes.icon, "https://example/notes.png");
  assert.match(notes.endpoint, /npx server/);
  const wiki = items.find((item) => item.name === "wiki");
  assert.equal(wiki.enabled, true);
  assert.equal(wiki.status, "connected");
  assert.equal(wiki.tools, 4);
  assert.equal(wiki.scope, "system");
});

test("agents: roster order, default mark and inventory row counts", async () => {
  const ctx = {
    get(key) {
      if (key === "agentPresets") {
        return {
          defaultId: "standard",
          list: async () => [
            { id: "minimal", order: 3 },
            { id: "standard", name: "Standard", order: 1, icon: "https://example/agent.png" },
          ],
        };
      }
      if (key === "pluginInventory") {
        return {
          list: async () => ({
            agentPresets: [
              { id: "standard", rows: [{ moduleName: "a", enabled: true }, { moduleName: "b", enabled: false }] },
            ],
          }),
        };
      }
      return null;
    },
  };
  const items = await listAgents(ctx);
  assert.equal(items[0].id, "standard");
  assert.equal(items[0].isDefault, true);
  assert.equal(items[0].name, "Standard");
  assert.equal(items[0].rows.length, 2);
  assert.equal(items[0].scope, "user");
  assert.equal(items[0].icon, "https://example/agent.png");
  assert.equal(items[1].scope, "system");
  assert.equal(items[1].isDefault, false);
});
