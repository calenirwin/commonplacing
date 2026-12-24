import assert from "node:assert/strict";
import test from "node:test";
import { connectorInfo, sourceForSave } from "../web/notebook.js";

test("Clearing a citation removes it while body-only edits keep source metadata", () => {
  const previous = {
    type: "book",
    title: "Pocket Atlas",
    attribution: "agent_inferred",
  };
  assert.equal(sourceForSave(previous, "book", {}), null);
  assert.deepEqual(
    sourceForSave(previous, "book", { title: previous.title }),
    previous,
  );
  const minimal = { type: "conversation", attribution: "unknown" };
  assert.deepEqual(sourceForSave(minimal, "conversation", {}), minimal);
  assert.equal(sourceForSave(null, "book", {}), null);
  assert.deepEqual(sourceForSave(null, "book", { creator: "A Reader" }), {
    type: "book",
    creator: "A Reader",
    attribution: "user_supplied",
  });
});

test("Private Site offers ChatGPT and identifies external setup without advertising its gateway as a public URL", () => {
  const { clients, endpoint } = connectorInfo(
    "site",
    "https://private.example",
  );
  assert.equal(endpoint, null);
  assert.deepEqual(
    clients.map((c) => c.name),
    ["ChatGPT", "Claude", "Gemini"],
  );
  assert.ok(!clients[0].setup);
  for (const c of clients.slice(1)) {
    assert.ok(c.setup.endsWith("#separate-cloudflare-account"));
    assert.ok(c.help.startsWith("https://"));
  }
});

test("Hosted OAuth clients share one MCP URL and local clients keep the loopback address", () => {
  const hosted = connectorInfo("oauth", "https://shelf.example");
  assert.equal(hosted.endpoint, "https://shelf.example/mcp");
  assert.ok(hosted.clients.every((c) => !c.setup));
  const local = connectorInfo("local", "http://127.0.0.1:8787");
  assert.equal(local.endpoint, "http://127.0.0.1:8787/mcp");
  assert.equal(local.clients[0].name, "Local client");
  assert.ok(local.clients.slice(1).every((c) => c.setup));
});
