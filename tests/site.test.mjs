import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { migrate } from "../scripts/database.mjs";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
const url = "https://book.example",
  user = "oai-authenticated-user-id";
let mf;
const dispatch = (path, init = {}) => mf.dispatchFetch(url + path, init);
const post = (path, obj, who = "alice", extra = {}) =>
  dispatch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-commonplacing": "reader",
      ...(who ? { [user]: who } : {}),
      Origin: url,
      ...extra,
    },
    body: JSON.stringify(obj),
  });
const api = async (name, args = {}, who) =>
  (await post("/api/" + name, args, who)).json();
const rpc = async (method, params = {}, who) =>
  (await post("/mcp", { jsonrpc: "2.0", method, id: 1, params }, who)).json();
const call = async (name, args = {}, who) =>
  (await rpc("tools/call", { name, arguments: args }, who)).result
    .structuredContent;
const note = (body) => ({
  body,
  kind: "observation",
  authorship: "user",
  topics: ["walks"],
});
const key = () => crypto.randomUUID();
before(async () => {
  mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: "dist/server/index.js",
      compatibilityDate: "2026-12-17",
      host: "127.0.0.1",
      port: 0,
      d1Databases: ["DB"],
      r2Buckets: ["BUCKET"],
    }),
  );
  await migrate(await mf.getD1Database("DB"));
});
after(async () => {
  await mf.dispose();
});
test("Sites discovery, valid tool schemas, restrictions on user data and browser origins", async () => {
  assert.deepEqual(
    (await rpc("server/discover", {}, null)).result.supportedVersions,
    ["2026-07-28"],
  );
  const tools = (await rpc("tools/list", {}, null)).result.tools;
  assert.equal(tools.length, 18);
  assert.ok(
    tools.every((t) => t.inputSchema.type === "object" && t.description),
  );
  assert.equal(
    (
      await post(
        "/mcp",
        {
          jsonrpc: "2.0",
          method: "tools/call",
          id: 1,
          params: { name: "shelf" },
        },
        null,
      )
    ).status,
    401,
  );
  assert.equal((await post("/api/shelf", {}, null)).status, 401);
  assert.equal(
    (await post("/api/shelf", {}, "alice", { Origin: "https://other.example" }))
      .status,
    403,
  );
  assert.equal(
    (await post("/api/shelf", {}, "alice", { "x-commonplacing": "" })).status,
    403,
  );
  assert.equal((await api("shelf", { owner: "bob" })).code, "invalid_input");
  for (const file of [
    "/",
    "/paper.css",
    "/reader.js",
    "/chickadee.webp",
    "/wordmark.svg",
    "/mark.svg",
    "/book.woff2",
  ]) {
    const r = await dispatch(file);
    assert.equal(r.status, 200);
    assert.ok(
      r.headers.get("content-security-policy").includes("default-src 'none'"),
    );
    assert.ok((await r.arrayBuffer()).byteLength > 0);
  }
});
test("An SDK client can discover and use the managed endpoint", async () => {
  const c = new Client({ name: "reader-test", version: "1" });
  const t = new StreamableHTTPClientTransport(new URL(url + "/mcp"), {
    fetch: (u, init) => {
      const headers = new Headers(init.headers);
      headers.set(user, "sdk");
      return mf.dispatchFetch(u.toString(), { ...init, headers });
    },
  });
  try {
    await c.connect(t);
    assert.equal((await c.listTools()).tools.length, 18);
    const r = await c.callTool({ name: "shelf", arguments: {} });
    assert.equal(r.structuredContent.volumes[0].pages, 0);
  } finally {
    await c.close();
  }
});
test("MCP and viewer share numbered pages, revisions, bookmarks and a reversible trash", async () => {
  const input = {
    key: key(),
    entry: note("# Notebook\n\nA blackbird in the lane."),
  };
  const saved = await call("save", input);
  assert.equal(saved.status, "saved");
  assert.equal(saved.entry.page_url, url + "/#book/1/1");
  assert.equal((await api("save", input)).entry.entry_id, saved.entry.entry_id);
  const entry_id = saved.entry.entry_id;
  assert.equal(
    (await api("contents", { volume: 1 })).entries[0].entry_id,
    entry_id,
  );
  assert.equal((await api("read", { entry_id }, "bob")).code, "not_found");
  assert.equal((await api("search", { query: "blackb" })).entries.length, 1);
  await api("bookmark", { entry_id, key: key(), bookmarked: true });
  assert.equal((await call("search", { bookmarked: true })).entries.length, 1);
  const edit = await api("revise", {
    entry_id,
    key: key(),
    body: "New observation.",
    authorship: "user",
    expected_revision: 1,
  });
  assert.deepEqual(edit.entry.topics, ["walks"]);
  assert.equal(
    (await call("read", { entry_id, include_history: true })).history.length,
    2,
  );
  assert.equal(
    (await call("trash", { entry_id, key: key(), expected_revision: 2 }))
      .status,
    "trashed",
  );
  assert.equal((await api("contents", { volume: 1 })).entries.length, 0);
  assert.equal((await api("search", { status: "trashed" })).entries.length, 1);
  assert.equal(
    (await api("restore", { entry_id, key: key(), expected_revision: 2 })).page,
    1,
  );
  assert.equal((await call("read", { entry_id })).entry.bookmarked, true);
});
test("Ordered commit rolls over at capacity, export is resumable and detects concurrent edits", async () => {
  const v = await api("create_volume", {
    title: "Reading",
    capacity: 2,
    cover: "clay",
    paper: "ruled",
    key: key(),
  });
  assert.equal(v.volume.volume, 2);
  const drafts = await call("capture", {
    key: key(),
    entries: ["one", "two", "three"].map(note),
  });
  const r = await api("commit", {
    key: key(),
    capture_id: drafts.capture_id,
    entries: drafts.entries.map(({ entry_id, revision }) => ({
      entry_id,
      revision,
    })),
  });
  assert.deepEqual(
    r.entries.map((e) => [e.volume, e.page]),
    [
      [2, 1],
      [2, 2],
      [3, 1],
    ],
  );
  const shelf = await call("shelf");
  assert.equal(shelf.active, 3);
  assert.equal(shelf.volumes[2].paper, "ruled");
  const a = await api("export_book", { limit: 2 });
  assert.equal(a.next_offset, 2);
  const b = await call("export_book", {
    limit: 2,
    offset: a.next_offset,
    book_revision: a.book_revision,
  });
  assert.equal(b.next_offset, null);
  await api("edit_volume", { volume: 3, cover: "ink", key: key() });
  assert.equal(
    (await api("export_book", { book_revision: a.book_revision })).code,
    "revision_conflict",
  );
});
test("Concurrent saves serialize without duplicate pages and concurrent retries reuse the receipt", async () => {
  const req = { key: key(), entry: note("identical") };
  const responses = await Promise.all(
    [req, req, { key: key(), entry: note("other") }].map((r) =>
      api("save", r, "parallel"),
    ),
  );
  assert.ok(
    responses.every((r) => r.ok),
    JSON.stringify(responses),
  );
  assert.deepEqual(responses[0], responses[1]);
  assert.deepEqual(
    (await api("contents", { volume: 1 }, "parallel")).entries.map(
      (e) => e.page,
    ),
    [1, 2],
  );
});
test("Uploaded photos are scoped to the account and cannot be attached by another reader", async () => {
  const buffer = await fs.readFile("web/chickadee.webp");
  const upload = (body) =>
    dispatch("/api/image", {
      method: "POST",
      body,
      headers: {
        [user]: "art",
        "Content-Type": "image/webp",
        "x-commonplacing": "reader",
        Origin: url,
      },
    });
  assert.equal((await upload("bad")).status, 400);
  const { image_id } = await (await upload(buffer)).json();
  assert.ok(image_id);
  const entry = { ...note("From the trail"), image_id };
  assert.equal(
    (await api("save", { entry, key: key() }, "bob")).code,
    "not_found",
  );
  assert.equal(
    (await api("save", { entry, key: key() }, "art")).entry.image_id,
    image_id,
  );
  assert.equal(
    (await dispatch("/images/" + image_id, { headers: { [user]: "bob" } }))
      .status,
    404,
  );
  const image = await dispatch("/images/" + image_id, {
    headers: { [user]: "art" },
  });
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), buffer);
});
test("Persisted D1 records and private image bytes survive a local runtime restart", async () => {
  const os = await import("node:os"),
    path = await import("node:path");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "book-restart-"));
  let runtime;
  try {
    const opts = convertV4MiniflareOptions({
      modules: true,
      scriptPath: "dist/server/index.js",
      host: "127.0.0.1",
      port: 0,
      compatibilityDate: "2026-12-17",
      d1Databases: ["DB"],
      r2Buckets: ["BUCKET"],
      resourcePersistencePath: root,
    });
    const fresh = async () => {
      runtime = new Miniflare(opts);
      await migrate(await runtime.getD1Database("DB"));
    };
    const send = async (name, body) =>
      (
        await runtime.dispatchFetch(url + "/api/" + name, {
          method: "POST",
          headers: {
            [user]: "restart",
            "Content-Type": "application/json",
            "x-commonplacing": "reader",
          },
          body: JSON.stringify(body),
        })
      ).json();
    await fresh();
    const x = await send("save", { key: key(), entry: note("still here") });
    assert.equal(x.ok, true);
    await (await runtime.getR2Bucket("BUCKET")).put("test", "image");
    await runtime.dispose();
    runtime = null;
    await fresh();
    assert.equal(
      (await send("read", { entry_id: x.entry.entry_id })).entry.body,
      "still here",
    );
    assert.equal(
      await (await (await runtime.getR2Bucket("BUCKET")).get("test")).text(),
      "image",
    );
  } finally {
    await runtime?.dispose();
    await fs.rm(root, { recursive: true, force: true });
  }
});
