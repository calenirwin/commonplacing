import {
  OAuthProvider,
  AuthorizationError,
  CimdFetchError,
  authorizationErrorRedirect,
  insufficientScope,
  type AuthRequest,
  type ConsentDescription,
  type OAuthResourceContext,
  type OAuthHelpers,
} from "@cloudflare/workers-oauth-provider";
import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  accessConfigured,
  accessOwner,
  usesAccess,
  type AccessSettings,
} from "./access";
import { web } from "./web";
import type { BookEnv } from "./mcp";
import { handleMcp } from "./streamable";
import { scopes } from "./contracts";

interface Env extends BookEnv, AccessSettings {
  MCP_URL: string;
  OAUTH_KV: KVNamespace;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  OAUTH_PROVIDER: OAuthHelpers;
}
type AuthProps = { owner: string };
const authScopes = [...scopes];
const esc = (value: string) =>
  value.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const labels: Record<string, string> = {
  "book:read": "Read notes, drafts and trash",
  "book:draft": "Create and discard drafts",
  "book:write": "Write notes and manage books",
  "book:export": "Export the book",
  "book:trash": "Move notes to trash and restore them",
  offline_access: "Stay connected",
};
const baseHeaders = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};
const jwks = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const random = () => crypto.randomUUID() + crypto.randomUUID();
async function s256(v: string) {
  return btoa(
    String.fromCharCode(
      ...new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)),
      ),
    ),
  )
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
function consentPage(c: ConsentDescription, handle: string) {
  const permissions = authScopes
    .map((scope) => {
      const read = scope === "book:read";
      const requested = c.scope.includes(scope);
      return `<label><input type="checkbox" name="scope" value="${esc(scope)}"
    ${read || requested ? "checked" : ""} ${read ? "disabled" : ""}>
    <span>${esc(labels[scope])}</span>${read ? "<small>Required</small>" : requested ? "<small>Requested</small>" : ""}</label>`;
    })
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Connect · Commonplacing</title><link rel="icon" href="/notebook.webp">
  <link rel="stylesheet" href="/paper.css"><script defer src="/consent.js"></script></head>
  <body class="consent"><main>
    <img src="/wordmark.svg?v=2" width="175" alt="Commonplacing">
    <h1>Connect ${esc(c.clientName)}?</h1>
    <p>${c.clientDomain ? "Published by <b>" + esc(c.clientDomain) + "</b>" : "The app supplied this name"}. Access returns to <b>${esc(c.redirectHost)}</b>.</p>
    ${c.redirectIsLoopback ? "<p>Continue only if you started this connection on your device.</p>" : ""}
    <form method="post" action="/authorize"><input type="hidden" name="handle" value="${esc(handle)}">
    <div class="grant-tools"><strong>Permissions</strong><button type="button" id="all" hidden>Select all</button></div>
    ${permissions}
    <div class="bar"><button name="decision" value="deny" class="quiet">Cancel</button>
    <button name="decision" value="approve" class="primary">Allow access</button></div></form>
  </main></body></html>`;
}
async function grant(
  oauth: OAuthHelpers,
  original: AuthRequest,
  owner: string,
  headers: Headers,
) {
  const { redirectTo } = await oauth.completeAuthorization({
    request: original,
    userId: owner,
    metadata: {},
    scope: original.scope,
    props: { owner },
  });
  headers.set("Location", redirectTo);
  headers.set("Referrer-Policy", "no-referrer");
  return new Response(null, { status: 302, headers });
}
async function readerLogin(
  env: Env,
  owner: string,
  headers: Headers,
  page: string | null,
) {
  const origin = new URL(env.MCP_URL).origin;
  const token = random();
  await env.OAUTH_KV.put("reader:" + (await s256(token)), owner, {
    expirationTtl: 604800,
  });
  headers.set(
    "Location",
    origin + (page && /^\d{1,9}\/\d{1,3}$/.test(page) ? "/#book/" + page : "/"),
  );
  headers.append(
    "Set-Cookie",
    "__Host-book=" +
      token +
      "; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800",
  );
  return new Response(null, { status: 302, headers });
}
async function accessLogin(req: Request, env: Env) {
  const url = new URL(req.url);
  const owner = await accessOwner(req, env).catch(() => null);
  if (!owner)
    return new Response("Sign in with the account that owns this book.", {
      status: 403,
      headers: baseHeaders,
    });
  if (!url.searchParams.has("state"))
    return readerLogin(
      env,
      owner,
      new Headers(baseHeaders),
      url.searchParams.get("book"),
    );
  // The provider checks the single-use transaction AND the HttpOnly browser cookie.
  const { request, headers } = await env.OAUTH_PROVIDER.finishUpstream(req);
  return grant(env.OAUTH_PROVIDER, request, owner, headers);
}
async function connections(req: Request, oauth: OAuthHelpers, owner: string) {
  const path = new URL(req.url).pathname;
  if (
    req.method !== "POST" ||
    req.headers.get("Origin") !== new URL(req.url).origin ||
    req.headers.get("x-commonplacing") !== "reader" ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return new Response("Forbidden", { status: 403, headers: baseHeaders });
  const respond = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  const input = await req
    .json<{ id?: unknown; cursor?: unknown }>()
    .catch(() => null);
  if (
    !input ||
    (input.cursor !== undefined && typeof input.cursor !== "string")
  )
    return respond({ ok: false, message: "Invalid request." }, 400);
  const { id, cursor } = input;
  if (path === "/api/disconnect") {
    if (!id || typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id))
      return respond({ ok: false, message: "Invalid connection." }, 400);
    await oauth.revokeGrant(id, owner);
    return respond({ ok: true });
  }
  const grants = await oauth.listUserGrants(owner, { limit: 20, cursor });
  return respond({
    ok: true,
    cursor: grants.cursor,
    connections: grants.items.map((g) => ({
      id: g.id,
      host: g.redirectUri ? new URL(g.redirectUri).hostname : "MCP client",
      permissions: g.scope.map((s) => labels[s] || s),
      created_at: new Date(g.createdAt * 1000).toISOString(),
    })),
  });
}
function configured(env: Env) {
  try {
    const u = new URL(env.MCP_URL);
    return (
      u.protocol === "https:" &&
      u.pathname === "/mcp" &&
      !u.search &&
      !u.hash &&
      (usesAccess(env)
        ? accessConfigured(env)
        : !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET)
    );
  } catch {
    return false;
  }
}
async function defaultFetch(req: Request, env: Env) {
  const url = new URL(req.url);
  const origin = new URL(env.MCP_URL).origin;
  const oauth = env.OAUTH_PROVIDER;
  const sid = req.headers
    .get("Cookie")
    ?.match(/(?:^|; *)__Host-book=([a-zA-Z0-9_-]+)/)?.[1];
  const sessionKey = sid ? "reader:" + (await s256(sid)) : null;
  if (url.pathname === "/login" && req.method === "GET") {
    if (usesAccess(env)) {
      try {
        return await accessLogin(req, env);
      } catch {
        return new Response("Connection expired. Start again from your app.", {
          status: 400,
          headers: baseHeaders,
        });
      }
    }
    const verifier = random(),
      nonce = random(),
      state = random();
    const target = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    target.search = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: origin + "/callback",
      response_type: "code",
      scope: "openid",
      state: "browser-" + state,
      nonce,
      code_challenge: await s256(verifier),
      code_challenge_method: "S256",
    }).toString();
    await env.OAUTH_KV.put(
      "login:" + state,
      JSON.stringify({ verifier, nonce, page: url.searchParams.get("book") }),
      { expirationTtl: 600 },
    );
    return new Response(null, {
      status: 302,
      headers: {
        ...baseHeaders,
        Location: target.href,
        "Set-Cookie":
          "__Host-login=" +
          state +
          "; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=600",
      },
    });
  }
  if (
    url.pathname === "/api/logout" &&
    req.method === "POST" &&
    req.headers.get("Origin") === origin
  ) {
    if (sessionKey) await env.OAUTH_KV.delete(sessionKey);
    return Response.json(
      { ok: true },
      {
        headers: {
          "Set-Cookie":
            "__Host-book=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
        },
      },
    );
  }
  if (url.pathname !== "/authorize" && url.pathname !== "/callback") {
    const owner = sessionKey ? await env.OAUTH_KV.get(sessionKey) : null;
    if (owner && ["/api/connections", "/api/disconnect"].includes(url.pathname))
      return connections(req, oauth, owner);
    return web(req, env, owner, "oauth");
  }
  try {
    if (url.pathname === "/authorize" && req.method === "GET") {
      const request = await oauth.parseAuthRequest(req);
      const details = await oauth.describeConsent(request);
      const c = await oauth.beginConsent(request);
      c.headers.set("Content-Type", "text/html; charset=utf-8");
      // A native form POST with no-referrer sends Origin: null. Keep the
      // same-origin CSRF check and suppress cross-origin referrers.
      c.headers.set("Referrer-Policy", "same-origin");
      c.headers.set(
        "Content-Security-Policy",
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; img-src 'self' data:; font-src 'self'; style-src 'self'; script-src 'self'",
      );
      return new Response(consentPage(details, c.handle), {
        headers: c.headers,
      });
    }
    if (url.pathname === "/authorize" && req.method === "POST") {
      if (req.headers.get("Origin") !== origin)
        return new Response("Open the authorization page again.", {
          status: 403,
        });
      const form = await req.formData();
      const handle = String(form.get("handle") ?? "");
      if (form.get("decision") !== "approve") {
        const denied = await oauth.denyConsent(req, handle);
        return new Response(null, { status: 302, headers: denied.headers });
      }
      const approved = await oauth.approveConsent(req, handle, {
        scope: [...new Set(["book:read", ...form.getAll("scope").map(String)])],
      });
      if (usesAccess(env)) {
        const { state, headers } = await oauth.beginUpstream(approved.request, {
          headers: approved.headers,
        });
        headers.set(
          "Location",
          origin + "/login?state=" + encodeURIComponent(state),
        );
        headers.set("Referrer-Policy", "no-referrer");
        return new Response(null, { status: 303, headers });
      }
      const verifier = random();
      const nonce = random();
      const { state, headers } = await oauth.beginUpstream(approved.request, {
        data: { verifier, nonce },
        headers: approved.headers,
      });
      const target = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      target.search = new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        redirect_uri: origin + "/callback",
        response_type: "code",
        scope: "openid",
        state,
        nonce,
        code_challenge: await s256(verifier),
        code_challenge_method: "S256",
      }).toString();
      headers.set("Location", target.toString());
      return new Response(null, { status: 302, headers });
    }
    if (
      !usesAccess(env) &&
      url.pathname === "/callback" &&
      req.method === "GET"
    ) {
      const state = url.searchParams.get("state") ?? "";
      const isWeb = state.startsWith("browser-");
      const upstream = isWeb
        ? null
        : await oauth.finishUpstream<{
            verifier: string;
            nonce: string;
            page?: string;
          }>(req);
      const headers = upstream?.headers ?? new Headers(baseHeaders);
      const login = state.slice(8);
      const cookie = req.headers
        .get("Cookie")
        ?.match(/(?:^|; *)__Host-login=([a-zA-Z0-9_-]+)/)?.[1];
      const data =
        upstream?.data ??
        (isWeb && login === cookie
          ? await env.OAUTH_KV.get<{
              verifier: string;
              nonce: string;
              page?: string;
            }>("login:" + login, "json")
          : null);
      if (!data)
        return new Response("Sign-in expired.", { status: 400, headers });
      if (isWeb) await env.OAUTH_KV.delete("login:" + login);
      if (url.searchParams.has("error")) {
        headers.set(
          "Location",
          upstream
            ? authorizationErrorRedirect(upstream.request, "access_denied")
            : origin,
        );
        return new Response(null, { status: 302, headers });
      }
      const code = url.searchParams.get("code");
      if (!code)
        return new Response("Missing authorization code.", {
          status: 400,
          headers: baseHeaders,
        });
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          grant_type: "authorization_code",
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: origin + "/callback",
          code_verifier: data.verifier,
        }),
      });
      if (!tokenResponse.ok)
        return new Response(
          "Sign-in failed. Start again from the MCP client.",
          { status: 400, headers: baseHeaders },
        );
      const got = await tokenResponse.json<{ id_token?: string }>();
      if (!got.id_token)
        return new Response("Sign-in failed.", {
          status: 400,
          headers: baseHeaders,
        });
      const { payload } = await jwtVerify(got.id_token, jwks, {
        issuer: ["https://accounts.google.com", "accounts.google.com"],
        audience: env.GOOGLE_CLIENT_ID,
      });
      if (
        !payload.sub ||
        payload.nonce !== data.nonce ||
        (payload.azp !== undefined && payload.azp !== env.GOOGLE_CLIENT_ID)
      )
        return new Response("Invalid identity.", {
          status: 400,
          headers: baseHeaders,
        });
      // Identity from verified issuer+subject, not an email address or user-provided tool argument.
      const owner = "google-" + encodeURIComponent(payload.sub);
      if (!upstream) {
        headers.append(
          "Set-Cookie",
          "__Host-login=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
        );
        return readerLogin(env, owner, headers, data.page ?? null);
      }
      return await grant(oauth, upstream.request, owner, headers);
    }
    return new Response("Not found", { status: 404, headers: baseHeaders });
  } catch (e) {
    if (e instanceof AuthorizationError && e.redirectTo)
      return Response.redirect(e.redirectTo, 302);
    if (e instanceof AuthorizationError || e instanceof CimdFetchError)
      return new Response(
        "Authorization expired or could not be verified. Start again.",
        { status: 400, headers: baseHeaders },
      );
    return new Response("Authorization unavailable. Try again.", {
      status: 503,
      headers: baseHeaders,
    });
  }
}
export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    if (!configured(env))
      return new Response("Commonplacing is not configured.", {
        status: 503,
        headers: baseHeaders,
      });
    const origin = new URL(env.MCP_URL).origin;
    if (new URL(req.url).origin !== origin)
      return new Response("Invalid host.", {
        status: 403,
        headers: baseHeaders,
      });
    const provider = new OAuthProvider<Env>({
      apiRoute: "/mcp",
      apiHandler: {
        fetch(request, env, authCtx) {
          const authorized = authCtx as OAuthResourceContext<AuthProps>;
          const props = authorized.props;
          const auth = authorized.auth;
          if (!props?.owner || !auth?.scope)
            return new Response("Unauthorized", {
              status: 401,
              headers: baseHeaders,
            });
          if (!auth.scope.includes("book:read"))
            return insufficientScope(auth, ["book:read"]);
          // Never trust an owner supplied in tool arguments.
          return handleMcp(request, env, authCtx, {
            owner: props.owner,
            client: auth.clientId ?? "authorized-client",
            scopes: auth.scope,
          });
        },
      },
      defaultHandler: { fetch: defaultFetch },
      authorizeEndpoint: "/authorize",
      tokenEndpoint: "/oauth/token",
      scopesSupported: authScopes,
      tokenExchangeCallback: ({ scope }) =>
        scope.includes("offline_access") ? {} : { refreshTokenTTL: 0 },
      requiredScopes: ["book:read"],
      resourceMetadata: {
        resource: env.MCP_URL,
        authorization_servers: [origin],
      },
      clientIdMetadataDocumentEnabled: true,
      clientRegistrationEndpoint: "/oauth/register",
    });
    return provider.fetch(req, env, ctx);
  },
};
