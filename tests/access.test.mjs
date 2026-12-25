import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { SignJWT, generateKeyPair, exportJWK } from "jose";
import { migrate } from "../scripts/database.mjs";

// dispatchFetch preserves the request URL but sends a loopback Host to workerd.
const base = "https://127.0.0.1";
const issuer = "https://shelf.cloudflareaccess.com";
const owner = "test@example.org";
const audience = "reader-audience";
const redirect_uri = "https://client.example/callback";
const resource = base + "/mcp";
const key = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(key.publicKey)), alg: "RS256", kid: "test" };
const sign = (email = owner, aud = audience) =>
  new SignJWT({ email })
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .setSubject("subject-1")
    .setIssuedAt()
    .setIssuer(issuer)
    .setAudience(aud)
    .setExpirationTime("5m")
    .sign(key.privateKey);
let mf;
const call = (path, opts = {}) =>
  mf.dispatchFetch(new URL(path, base).href, { redirect: "manual", ...opts });
const cookies = (r) =>
  r.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
const login = async (path, cookie = "", jwt = null) =>
  call(path, {
    headers: { cookie, "Cf-Access-Jwt-Assertion": jwt ?? (await sign()) },
  });
const api = (name, cookie, body = {}, origin = base) =>
  call("/api/" + name, {
    method: "POST",
    body: JSON.stringify(body),
    headers: {
      cookie,
      origin,
      "x-commonplacing": "reader",
      "content-type": "application/json",
    },
  });
const form = (path, params, cookie = "") =>
  call(path, {
    method: "POST",
    headers: {
      cookie,
      origin: base,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });
const rpc = (token, method, params = {}) =>
  call("/mcp", {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    headers: {
      authorization: "Bearer " + token,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-11-25",
    },
  });
async function result(token, method, params) {
  const r = await rpc(token, method, params);
  const raw = await r.text();
  assert.equal(r.status, 200, raw.slice(0, 250));
  return JSON.parse(
    raw.startsWith("event:") || raw.startsWith("data:")
      ? raw
          .split("\n")
          .find((l) => l.startsWith("data:"))
          .slice(5)
      : raw,
  );
}
before(async () => {
  mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: ".wrangler/production-build/cloudflare.js",
      compatibilityDate: "2026-12-17",
      compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
      d1Databases: ["DB"],
      r2Buckets: ["BUCKET"],
      kvNamespaces: ["OAUTH_KV"],
      host: "127.0.0.1",
      port: 0,
      bindings: {
        MCP_URL: resource,
        ACCESS_ISSUER: issuer,
        ACCESS_AUD: audience,
        OWNER_EMAIL: owner,
      },
      outboundService: async (req) => {
        if (req.url === issuer + "/cdn-cgi/access/certs")
          return Response.json({ keys: [jwk] });
        return new Response(null, { status: 404 });
      },
    }),
  );
  await migrate(await mf.getD1Database("DB"));
});
after(async () => {
  await mf.dispose();
});

test("The public sample has no shelf access. Login requires a signed assertion for this application and owner.", async () => {
  assert.equal((await (await call("/api/session")).json()).mode, "preview");
  assert.equal((await api("shelf", "")).status, 401);
  assert.equal(
    (
      await call("/login", {
        headers: { "Cf-Access-Authenticated-User-Email": owner },
      })
    ).status,
    403,
  );
  assert.equal(
    (await login("/login", "", await sign("other@example.org"))).status,
    403,
  );
  assert.equal(
    (await login("/login", "", await sign(owner, "different-app"))).status,
    403,
  );
  const r = await login("/login?book=2%2F12");
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("Location"), base + "/#book/2/12");
  assert.match(r.headers.get("set-cookie"), /Secure; HttpOnly; SameSite=Lax/);
  const session = cookies(r);
  assert.equal((await api("shelf", session)).status, 200);
  assert.equal(
    (await api("connections", session, {}, "https://wrong.example")).status,
    403,
  );
  assert.equal((await api("logout", session)).status, 200);
  assert.equal((await api("shelf", session)).status, 401);
});

async function authorize(scopes) {
  const reg = await call("/oauth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Reader Test",
      redirect_uris: [redirect_uri],
      grant_types: ["authorization_code", "refresh_token"],
      token_endpoint_auth_method: "none",
      response_types: ["code"],
    }),
  });
  const { client_id } = await reg.json();
  assert.ok(client_id);
  const verifier = randomBytes(40).toString("base64url");
  const params = new URLSearchParams({
    client_id,
    redirect_uri,
    resource,
    state: "from-the-client",
    response_type: "code",
    scope: "book:read",
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  const start = await call("/authorize?" + params);
  const html = await start.text();
  assert.equal(start.status, 200, html.slice(0, 240));
  assert.equal(start.headers.get("Referrer-Policy"), "same-origin");
  assert.match(
    start.headers.get("Content-Security-Policy"),
    /frame-ancestors 'none'/,
  );
  const handle = html.match(/name="handle" value="([^"]+)"/)?.[1];
  assert.ok(handle);
  const approve = new URLSearchParams({ handle, decision: "approve" });
  for (const s of scopes) approve.append("scope", s);
  const crossSite = await call("/authorize", {
    method: "POST",
    body: approve.toString(),
    headers: {
      cookie: cookies(start),
      origin: "https://wrong.example",
      "content-type": "application/x-www-form-urlencoded",
    },
  });
  assert.equal(crossSite.status, 403);
  const consent = await form("/authorize", approve, cookies(start));
  assert.equal(consent.status, 303, await consent.text());
  const back = consent.headers.get("location");
  assert.equal((await login(back)).status, 400);
  const accepted = await login(back, cookies(consent));
  assert.equal(accepted.status, 302, await accepted.text());
  const redirect = new URL(accepted.headers.get("location"));
  assert.equal(redirect.origin + redirect.pathname, redirect_uri);
  assert.equal(redirect.searchParams.get("state"), "from-the-client");
  const params2 = new URLSearchParams({
    grant_type: "authorization_code",
    client_id,
    redirect_uri,
    resource,
    code_verifier: verifier,
    code: redirect.searchParams.get("code"),
  });
  const tokens = await form("/oauth/token", params2);
  const data = await tokens.json();
  assert.equal(tokens.status, 200, data.error_description);
  return { client_id, ...data };
}
test("Consenting to read only omits mutation tools and issues no refresh token", async () => {
  const { access_token, refresh_token } = await authorize([]);
  assert.equal(refresh_token, undefined);
  const tools = (await result(access_token, "tools/list")).result.tools;
  assert.equal(tools.length, 5);
  assert.ok(tools.every((t) => t.annotations.readOnlyHint));
  const denied = await result(access_token, "tools/call", {
    name: "save",
    arguments: {},
  });
  assert.ok(denied.error || denied.result?.isError);
});
test("Full OAuth flow shares a page with the viewer, supports refresh and revokes the grant", async () => {
  const { client_id, access_token, refresh_token } = await authorize([
    "book:draft",
    "book:write",
    "book:trash",
    "book:export",
    "offline_access",
  ]);
  assert.ok(refresh_token);
  assert.equal(
    (await result(access_token, "tools/list")).result.tools.length,
    18,
  );
  const receipt = await result(access_token, "tools/call", {
    name: "save",
    arguments: {
      key: crypto.randomUUID(),
      entry: { kind: "observation", body: "Shared note", authorship: "user" },
    },
  });
  const { entry } = receipt.result.structuredContent;
  assert.equal(entry.page_url, base + "/#book/1/1");
  const session = cookies(await login("/login"));
  const read = await (
    await api("read", session, { entry_id: entry.entry_id })
  ).json();
  assert.equal(read.entry.body, "Shared note");
  const { access_token: renewed } = await (
    await form(
      "/oauth/token",
      new URLSearchParams({
        grant_type: "refresh_token",
        client_id,
        refresh_token,
        resource,
      }),
    )
  ).json();
  assert.ok(renewed);
  assert.equal((await rpc(renewed, "tools/list")).status, 200);
  const { connections } = await (await api("connections", session)).json();
  const grant = connections.find((v) => v.permissions.length === 6);
  assert.equal(grant.host, "client.example");
  assert.equal(
    (await api("disconnect", session, { id: grant.id })).status,
    200,
  );
  assert.equal((await rpc(renewed, "tools/list")).status, 401);
});
