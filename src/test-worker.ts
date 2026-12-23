// Bundled exclusively for the loopback integration suite.
import { handleMcp } from "./streamable";
import { scopes } from "./contracts";
import type { BookEnv } from "./mcp";
export default {
  async fetch(req: Request, env: BookEnv, ctx: ExecutionContext) {
    const url = new URL(req.url);
    if (!["127.0.0.1", "localhost"].includes(url.hostname))
      return new Response(null, { status: 403 });
    const token = req.headers.get("Authorization");
    const owner =
      token === "Bearer synthetic-bob"
        ? "synthetic-bob"
        : token === "Bearer synthetic-reader" ||
            token === "Bearer synthetic-alice"
          ? "synthetic-alice"
          : null;
    if (!owner) return new Response(null, { status: 401 });
    if (url.pathname !== "/mcp") return new Response(null, { status: 404 });
    return handleMcp(req, env, ctx, {
      owner,
      client: "synthetic-test-client",
      scopes: token === "Bearer synthetic-reader" ? ["book:read"] : scopes,
    });
  },
};
