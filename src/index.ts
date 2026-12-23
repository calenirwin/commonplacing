// Only for the Sites gateway, which authenticates and injects identity.
// A standalone Worker MUST use cloudflare.ts instead.
import { web } from "./web";
import { siteMcp, type BookEnv } from "./mcp";
import { scopes } from "./contracts";
export default {
  async fetch(req: Request, env: BookEnv) {
    const url = new URL(req.url);
    const owner = req.headers.get("oai-authenticated-user-id") ?? "";
    if (url.pathname === "/mcp") {
      if (req.headers.has("Origin") && req.headers.get("Origin") !== url.origin)
        return new Response(null, { status: 403 });
      return siteMcp(req, env, { owner, client: "sites-mcp", scopes });
    }
    return web(req, env, owner, "site");
  },
};
