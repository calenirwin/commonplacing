import { migrate } from "../scripts/database.mjs";
import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import os from "node:os";
// Some restricted CI environments cannot enumerate interfaces; this is only a
// synthetic loopback specification for Miniflare, never a production fallback.
try {
  os.networkInterfaces();
} catch (e) {
  if (!String(e).includes("uv_interface_addresses")) throw e;
  os.networkInterfaces = () => ({
    lo: [
      {
        address: "127.0.0.1",
        family: "IPv4",
        internal: true,
        netmask: "255.0.0.0",
        cidr: "127.0.0.1/8",
        mac: "00:00:00:00:00:00",
      },
    ],
  });
}
const { Miniflare, convertV4MiniflareOptions } = await import("miniflare");
const { Client, StreamableHTTPClientTransport } =
  await import("@modelcontextprotocol/client");
const base = "http://127.0.0.1";
let mf, alice, bob, reader, prod;
const idKey = (v) => "fixture-" + v;
const entryFor = (body, kind = "observation", source) => ({
  kind,
  body,
  authorship: kind === "quotation" ? "external" : "user",
  ...(source ? { source } : {}),
  topics: ["learning"],
});
const pick = (e) => ({ entry_id: e.entry_id, revision: e.revision });
async function client(token, customFetch) {
  const c = new Client({ name: "commonplacing-integration", version: "1.0.0" });
  const t = new StreamableHTTPClientTransport(new URL(base + "/mcp"), {
    requestInit: { headers: { Authorization: "Bearer " + token } },
    fetch:
      customFetch ?? ((url, init) => mf.dispatchFetch(url.toString(), init)),
  });
  await c.connect(t);
  return c;
}
async function call(c, name, args) {
  const result = await c.callTool({ name, arguments: args });
  return result.structuredContent ?? JSON.parse(result.content[0].text);
}
async function stage(c, key, entries) {
  const r = await call(c, "capture", { key: idKey(key), entries });
  assert.equal(r.ok, true);
  assert.equal(r.status, "draft");
  return r;
}
async function save(c, key, draft, entries = draft.entries) {
  return call(c, "commit", {
    key: idKey(key),
    capture_id: draft.capture_id,
    entries: entries.map(pick),
  });
}
before(async () => {
  mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: ".wrangler/test-build/test-worker.js",
      compatibilityDate: "2026-12-22",
      compatibilityFlags: ["nodejs_compat"],
      d1Databases: ["DB"],
      host: "127.0.0.1",
      port: 0,
    }),
  );
  await migrate(await mf.getD1Database("DB"));
  alice = await client("synthetic-alice");
  bob = await client("synthetic-bob");
  reader = await client("synthetic-reader");
});
after(async () => {
  await Promise.allSettled([alice?.close(), bob?.close(), reader?.close()]);
  await mf?.dispose();
  await prod?.dispose();
});
let walk, passage, reflection;
test("1. Real MCP tools and scoped discovery; production rejects absent configuration", async () => {
  assert.equal((await alice.listTools()).tools.length, 18);
  const names = (await reader.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(names, ["contents", "read", "revisit", "search", "shelf"]);
  const denied = await mf.dispatchFetch(base + "/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(denied.status, 401);
  prod = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: ".wrangler/production-build/cloudflare.js",
      compatibilityDate: "2026-12-22",
      compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
      d1Databases: ["DB"],
      kvNamespaces: ["OAUTH_KV"],
      bindings: { MCP_URL: "" },
      host: "127.0.0.1",
      port: 0,
    }),
  );
  assert.equal(
    (await prod.dispatchFetch(base + "/mcp", { method: "POST" })).status,
    503,
  );
});
test("2. selective walk capture; draft text excluded, saved receipt survives dropped response", async () => {
  const draft = await stage(alice, "walk", [
    entryFor("I can recognize a diagram without being able to redraw it."),
    entryFor("Unrelated sentence, omit this."),
  ]);
  walk = draft.entries[0];
  assert.deepEqual(
    (await call(alice, "search", { query: "diagram" })).entries,
    [],
  );
  assert.equal(
    (await call(alice, "search", { status: "draft" })).entries.length,
    2,
  );
  let dropped = false,
    firstReceipt;
  const lossy = await client("synthetic-alice", async (url, init) => {
    const response = await mf.dispatchFetch(url.toString(), init);
    if (
      !dropped &&
      typeof init?.body === "string" &&
      init.body.includes('"name":"commit"')
    ) {
      dropped = true;
      firstReceipt = await response.clone().text();
      throw new TypeError("Synthetic lost response");
    }
    return response;
  });
  const args = {
    key: idKey("walk-save"),
    capture_id: draft.capture_id,
    entries: [pick(walk)],
  };
  await assert.rejects(() =>
    lossy.callTool({ name: "commit", arguments: args }),
  );
  assert.ok(dropped);
  assert.ok(firstReceipt.includes(walk.entry_id));
  assert.ok(firstReceipt.includes('"status":"saved"'));
  await lossy.close();
  const fresh = await client("synthetic-alice");
  const actual = await call(fresh, "commit", args);
  assert.equal(actual.ok, true);
  assert.equal(actual.entries[0].entry_id, walk.entry_id);
  const payload = firstReceipt.startsWith("event:")
    ? firstReceipt
        .split("\n")
        .find((line) => line.startsWith("data: "))
        .slice(6)
    : firstReceipt;
  const parsed = JSON.parse(payload);
  assert.deepEqual(actual, parsed.result.structuredContent);
  assert.equal(
    (await call(fresh, "search", { query: "diagram" })).entries.length,
    1,
  );
  assert.equal(
    (
      await call(fresh, "discard", {
        key: idKey("walk-discard"),
        capture_id: draft.capture_id,
      })
    ).discarded.length,
    1,
  );
  assert.deepEqual(
    (await call(fresh, "search", { query: "unrelated" })).entries,
    [],
  );
  await fresh.close();
});
test("3. same words as a distinct capture create a new identity; changed retry key rejected", async () => {
  const same = await stage(alice, "walk-again", [entryFor(walk.body)]);
  assert.notEqual(same.entries[0].entry_id, walk.entry_id);
  const repeat = await call(alice, "capture", {
    key: idKey("walk-again"),
    entries: [entryFor(walk.body)],
  });
  assert.deepEqual(repeat, same);
  const conflict = await call(alice, "capture", {
    key: idKey("walk-again"),
    entries: [entryFor("different text")],
  });
  assert.equal(conflict.code, "idempotency_conflict");
  await save(alice, "walk-again-save", same);
  assert.equal(
    (await call(alice, "search", { query: "diagram" })).entries.length,
    2,
  );
});
test("4. textbook quotation and user reflection preserve separate authorship and locator", async () => {
  const source = {
    type: "book",
    title: "Synthetic technical textbook",
    creator: "Fixture author",
    locator: "p. 17",
    attribution: "user_supplied",
  };
  const draft = await stage(alice, "study", [
    entryFor(
      "A diagram can be reconstructed from its components.",
      "quotation",
      source,
    ),
    entryFor(
      "I now think the redraw is the check, not the study method.",
      "reflection",
      source,
    ),
  ]);
  const result = await save(alice, "study-save", draft);
  [passage, reflection] = result.entries;
  assert.equal(passage.authorship, "external");
  assert.equal(reflection.authorship, "user");
  assert.equal(passage.source.locator, "p. 17");
  assert.equal(reflection.source_id, passage.source_id);
  const connection = await call(alice, "link", {
    key: idKey("link"),
    from_entry: walk.entry_id,
    to_entry: reflection.entry_id,
    kind: "develops",
  });
  assert.equal(connection.ok, true);
  const fresh = await client("synthetic-alice");
  const found = await call(fresh, "search", { query: "redraw" });
  assert.ok(found.entries.some((e) => e.entry_id === reflection.entry_id));
  assert.ok(found.entries.some((e) => e.entry_id === walk.entry_id));
  const exact = await call(fresh, "read", { entry_id: reflection.entry_id });
  assert.equal(exact.relationships[0].from_entry, walk.entry_id);
  assert.equal(exact.entry.body, reflection.body);
  await fresh.close();
});
test("5. account isolation across search, read, links, export and write", async () => {
  assert.deepEqual(
    (await call(bob, "search", { query: "diagram" })).entries,
    [],
  );
  assert.equal(
    (await call(bob, "read", { entry_id: walk.entry_id })).code,
    "not_found",
  );
  assert.equal(
    (
      await call(bob, "revise", {
        key: idKey("invalid-revise"),
        entry_id: walk.entry_id,
        expected_revision: 1,
        body: "bad",
        authorship: "user",
      })
    ).code,
    "not_found",
  );
  assert.equal((await call(bob, "export_book", {})).manifest.entries.length, 0);
  assert.ok(
    (await call(reader, "search", { query: "diagram" })).entries.length > 0,
  );
  await assert.rejects(async () => {
    const r = await reader.callTool({
      name: "commit",
      arguments: {
        key: "forbidden",
        capture_id: walk.capture_id,
        entries: [pick(walk)],
      },
    });
    if (r.isError) throw new Error("write refused");
  });
});
test("6. stale draft approval rejects entire selection; current revision works", async () => {
  const draft = await stage(alice, "stale", [
    entryFor("Original draft"),
    entryFor("Second draft"),
  ]);
  const edited = await call(alice, "revise", {
    key: idKey("draft-edit"),
    entry_id: draft.entries[1].entry_id,
    expected_revision: 1,
    body: "New reviewed draft",
    authorship: "user",
  });
  assert.equal(edited.entry.revision, 2);
  const stale = await save(alice, "stale-commit", draft);
  assert.equal(stale.code, "revision_conflict");
  assert.deepEqual(
    (await call(alice, "search", { query: "Original draft" })).entries.filter(
      (e) => e.entry_id === draft.entries[0].entry_id,
    ),
    [],
  );
  assert.equal(
    (
      await save(alice, "current-commit", draft, [
        draft.entries[0],
        edited.entry,
      ])
    ).ok,
    true,
  );
});
test("7. injected SQL abort rolls back entries, search rows, book revision and receipt", async () => {
  const draft = await stage(alice, "rollback", [
    entryFor("Rollback first"),
    entryFor("Rollback second"),
  ]);
  const db = await mf.getD1Database("DB");
  const doomed = draft.entries[1].entry_id;
  assert.match(doomed, /^[a-f0-9-]{36}$/);
  await db
    .prepare(
      "CREATE TRIGGER fail_fixture BEFORE UPDATE OF status ON entries WHEN OLD.id='" +
        doomed +
        "' AND NEW.status='saved' BEGIN SELECT RAISE(ABORT,'synthetic_failure'); END",
    )
    .run();
  const args = {
    key: idKey("rollback-commit"),
    capture_id: draft.capture_id,
    entries: draft.entries.map(pick),
  };
  await assert.rejects(async () => {
    const r = await alice.callTool({ name: "commit", arguments: args });
    if (r.isError) throw Error("rolled back");
  });
  const afterFail = await call(alice, "search", { query: "Rollback" });
  assert.equal(afterFail.entries.length, 0);
  assert.equal(afterFail.book_revision, draft.book_revision);
  assert.equal(
    (await call(alice, "read", { entry_id: draft.entries[0].entry_id })).entry
      .status,
    "draft",
  );
  await db.prepare("DROP TRIGGER fail_fixture").run();
  const result = await call(alice, "commit", args);
  assert.equal(result.entries.length, 2);
  assert.equal(result.book_revision, draft.book_revision + 1);
});
test("8. history, stable snapshot export, subsequent edit and trash", async () => {
  const edited = await call(alice, "revise", {
    key: idKey("reflection-edit"),
    entry_id: reflection.entry_id,
    expected_revision: 1,
    body: "A redraw is a retrieval check.",
    authorship: "user",
    topics: ["learning"],
  });
  assert.equal(edited.entry.revision, 2);
  assert.equal(edited.entry.source.locator, "p. 17");
  const archive = await call(alice, "export_book", {});
  const offline = JSON.parse(JSON.stringify(archive.manifest));
  const next = await call(alice, "revise", {
    key: idKey("reflection-edit-again"),
    entry_id: reflection.entry_id,
    expected_revision: 2,
    body: "Third thought, after the export.",
    authorship: "user",
  });
  assert.equal(next.entry.revision, 3);
  assert.equal(
    offline.entries.find((e) => e.entry_id === reflection.entry_id).revision,
    2,
  );
  assert.equal(
    offline.revisions.filter((e) => e.entry_id === reflection.entry_id).length,
    2,
  );
  assert.equal(
    offline.sources.find((s) => s.source_id === passage.source_id).locator,
    "p. 17",
  );
  assert.equal(offline.relationships[0].from_entry, walk.entry_id);
  assert.ok(archive.markdown.includes("A redraw is a retrieval check."));
  const history = await call(alice, "read", {
    entry_id: reflection.entry_id,
    include_history: true,
  });
  assert.deepEqual(
    history.history.map((e) => e.revision),
    [1, 2, 3],
  );
  assert.equal(
    (await call(alice, "read", { entry_id: reflection.entry_id, revision: 1 }))
      .entry.body,
    reflection.body,
  );
  assert.equal(
    (
      await call(alice, "trash", {
        key: idKey("trash"),
        entry_id: reflection.entry_id,
        expected_revision: 3,
      })
    ).status,
    "trashed",
  );
  assert.equal(
    (await call(alice, "read", { entry_id: reflection.entry_id })).code,
    "not_found",
  );
  assert.ok(
    !(await call(alice, "search", { query: "Third thought" })).entries.some(
      (e) => e.entry_id === reflection.entry_id,
    ),
  );
  const current = (await call(alice, "export_book", {})).manifest;
  assert.ok(!current.entries.some((e) => e.entry_id === reflection.entry_id));
  assert.ok(
    !current.relationships.some((e) => e.to_entry === reflection.entry_id),
  );
});
test("9. bounded query syntax and cross-origin request rejected", async () => {
  const weird = await call(alice, "search", {
    query: '" OR * NOT ( something )',
  });
  assert.equal(weird.ok, true);
  const bad = await mf.dispatchFetch(base + "/mcp", {
    method: "POST",
    headers: {
      Authorization: "Bearer synthetic-alice",
      Origin: "https://evil.example",
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  assert.equal(bad.status, 403);
});
test("10. legacy Streamable HTTP tool discovery works on the same stateless endpoint", async () => {
  const headers = {
    Authorization: "Bearer synthetic-alice",
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": "2025-11-25",
  };
  const rpc = async (method, params, id) => {
    const r = await mf.dispatchFetch(base + "/mcp", {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", method, params, id }),
    });
    assert.equal(r.status, 200);
    const t = await r.text();
    return JSON.parse(
      t.startsWith("event:")
        ? t
            .split("\n")
            .find((x) => x.startsWith("data: "))
            .slice(6)
        : t,
    );
  };
  const init = await rpc(
    "initialize",
    {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "legacy-fixture", version: "1.0" },
    },
    1,
  );
  assert.equal(init.result.protocolVersion, "2025-11-25");
  const result = await rpc("tools/list", {}, 2);
  assert.equal(result.result.tools.length, 18);
});
test("11. configured production discovery and bearer challenge without real secrets", async () => {
  const url = "https://commonplacing.example";
  const p = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: ".wrangler/production-build/cloudflare.js",
      compatibilityDate: "2026-12-22",
      compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
      d1Databases: ["DB"],
      kvNamespaces: ["OAUTH_KV"],
      bindings: {
        MCP_URL: url + "/mcp",
        GOOGLE_CLIENT_ID: "synthetic-test-client",
        GOOGLE_CLIENT_SECRET: "synthetic-test-secret",
      },
      host: "127.0.0.1",
      port: 0,
    }),
  );
  try {
    const unauthorized = await p.dispatchFetch(url + "/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(unauthorized.status, 401);
    assert.match(
      unauthorized.headers.get("WWW-Authenticate"),
      /resource_metadata/,
    );
    const metadata = await p.dispatchFetch(
      url + "/.well-known/oauth-protected-resource/mcp",
    );
    assert.equal(metadata.status, 200);
    const body = await metadata.json();
    assert.equal(body.resource, url + "/mcp");
    const wrong = await p.dispatchFetch(url + "/mcp", {
      method: "POST",
      headers: {
        Authorization: "Bearer invalid",
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    assert.equal(wrong.status, 401);
  } finally {
    await p.dispose();
  }
});
