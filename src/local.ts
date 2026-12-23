import { web } from "./web";
import { scopes } from "./contracts";
import { siteMcp, type BookEnv } from "./mcp";
// Only bundled by the development server, never shipped to Sites.
export default {
  async fetch(req: Request, env: BookEnv & { LOCAL_TOKEN: string }) {
    const u = new URL(req.url);
    const host = u.hostname;
    if (!["127.0.0.1", "localhost", "[::1]"].includes(host))
      return new Response("Loopback only", { status: 403 });
    if (u.pathname === "/mcp") {
      if (
        !env.LOCAL_TOKEN ||
        req.headers.get("Authorization") !== "Bearer " + env.LOCAL_TOKEN
      )
        return new Response(null, { status: 401 });
      return siteMcp(req, env, { owner: "local", client: "local-mcp", scopes });
    }
    return web(req, env, "local", "local");
  },
};
