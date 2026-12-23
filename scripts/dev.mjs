import "./build.mjs";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { migrate } from "./database.mjs";
import fs from "node:fs/promises";
import { randomBytes } from "node:crypto";
const dir = ".wrangler/commonplacing";
await fs.mkdir(dir, { recursive: true, mode: 0o700 });
const tokenFile = dir + "/mcp-token";
try {
  await fs.writeFile(tokenFile, randomBytes(32).toString("hex"), {
    flag: "wx",
    mode: 0o600,
  });
} catch (e) {
  if (e.code !== "EEXIST") throw e;
}
await build({
  entryPoints: ["src/local.ts"],
  outfile: dir + "/local.js",
  bundle: true,
  format: "esm",
  target: "es2022",
});
const flag = process.argv.indexOf("--port");
const port = Number(
  flag >= 0 ? process.argv[flag + 1] : (process.env.PORT ?? 8787),
);
const mf = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    scriptPath: dir + "/local.js",
    compatibilityDate: "2026-12-17",
    host: "127.0.0.1",
    port,
    d1Databases: ["DB"],
    r2Buckets: ["BUCKET"],
    resourcePersistencePath: dir + "/state",
    bindings: { LOCAL_TOKEN: await fs.readFile(tokenFile, "utf8") },
  }),
);
await migrate(await mf.getD1Database("DB"));
console.log(
  "Commonplacing ready at " +
    (await mf.ready).href +
    " · Local MCP token in " +
    tokenFile,
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await mf.dispose();
    process.exit(0);
  });
