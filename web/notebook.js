// The editor can receive an MCP citation that specifies only a source type.
// Keep it on a text-only edit. Clearing a filled citation removes it.
export function sourceForSave(previous, type, fields) {
  const hadOnlyType =
    previous &&
    !["title", "creator", "locator", "url", "context"].some((k) => previous[k]);
  if (!Object.keys(fields).length && !hadOnlyType) return null;
  return {
    type,
    ...fields,
    attribution: previous?.attribution ?? "user_supplied",
  };
}

// Only an independently hosted OAuth deployment has a connector URL suitable
// for remote clients. The managed Site and loopback books have separate storage.
export function connectorInfo(mode, origin) {
  const hosted = mode === "oauth" || mode === "preview";
  const setup =
    "https://github.com/calenirwin/commonplacing/blob/main/docs/ARCHITECTURE.md#separate-cloudflare-account";
  const remote = [
    [
      "ChatGPT",
      "In Plugins, choose + → Add custom MCP server. Paste the URL and choose OAuth. Select all permissions for all 18 tools.",
      "https://developers.openai.com/plugins/deploy/connect-chatgpt",
    ],
    [
      "Claude",
      "In Connectors, choose Add custom connector. Enter the server URL and select OAuth with automatic registration.",
      "https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp",
    ],
    [
      "Gemini",
      "On the web, open Connected Apps. Add a custom app using the server URL and sign in.",
      "https://support.google.com/gemini/answer/17209137",
    ],
  ];
  const clients = remote.map(([name, steps, help], i) => {
    if (mode === "site" && i === 0)
      return {
        name,
        steps:
          "Choose Commonplacing in ChatGPT Plugins or Codex. Try asking “Show me my Commonplacing books.”",
      };
    return { name, steps, help, setup: hosted ? null : setup };
  });
  if (mode === "local")
    clients.unshift({
      name: "Local client",
      steps:
        "Use Streamable HTTP with the bearer token in .wrangler/commonplacing/mcp-token on this device.",
    });
  return {
    clients,
    endpoint: hosted || mode === "local" ? new URL("/mcp", origin).href : null,
    description: hosted
      ? "Use this URL to read and save notes from your chats."
      : mode === "local"
        ? "This address works on this device only."
        : "Read and save notes from your chats.",
  };
}
