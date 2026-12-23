import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { contracts, toolScopes } from "./contracts";
import {
  names,
  annotations,
  descriptions,
  instructions,
  invoke,
  resultFor,
  type BookEnv,
  type Principal,
} from "./mcp";
export function handleMcp(
  request: Request,
  env: BookEnv,
  ctx: ExecutionContext,
  principal: Principal,
) {
  const host = new URL(request.url).hostname;
  return createMcpHandler(
    () => {
      const server = new McpServer(
        { name: "Commonplacing", version: "0.2.0" },
        { instructions },
      );
      for (const name of names) {
        if (!principal.scopes.includes(toolScopes[name])) continue;
        server.registerTool(
          name,
          {
            title: name.replaceAll("_", " "),
            description: descriptions[name],
            inputSchema: contracts[name],
            annotations: annotations(name),
          },
          async (args: unknown) =>
            resultFor(
              await invoke(env, principal, name, args),
              new URL(request.url).origin,
            ),
        );
      }
      return server;
    },
    {
      route: "/mcp",
      allowedHostnames: [host],
      corsOptions: false,
      allowedOriginHostnames: [host],
    },
  )(request, env, ctx);
}
