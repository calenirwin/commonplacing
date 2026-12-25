import { build } from "esbuild";
import fs from "node:fs/promises";
const read = async (path) => (await fs.readFile(path)).toString("base64");
const app = await build({
  entryPoints: ["web/reader.js"],
  write: false,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "inline",
});
const assets = {
  "/": ["text/html; charset=utf-8", await read("web/index.html")],
  "/reader.js": [
    "text/javascript; charset=utf-8",
    Buffer.from(app.outputFiles[0].contents).toString("base64"),
  ],
  "/consent.js": [
    "text/javascript; charset=utf-8",
    await read("web/consent.js"),
  ],
  "/paper.css": ["text/css; charset=utf-8", await read("web/paper.css")],
  "/chickadee.webp": ["image/webp", await read("web/chickadee.webp")],
  "/wordmark.svg": ["image/svg+xml", await read("web/wordmark.svg")],
  "/mark.svg": ["image/svg+xml", await read("web/mark.svg")],
};
const fonts = {
  book: "@fontsource-variable/source-serif-4/files/source-serif-4-latin-standard-normal",
  italic:
    "@fontsource-variable/source-serif-4/files/source-serif-4-latin-standard-italic",
  sans: "@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal",
  script: "@fontsource/caveat/files/caveat-latin-500-normal",
};
for (const [key, path] of Object.entries(fonts))
  assets["/" + key + ".woff2"] = [
    "font/woff2",
    await read("node_modules/" + path + ".woff2"),
  ];
const licenses = await Promise.all(
  [
    ...new Set(Object.values(fonts).map((path) => path.split("/files/")[0])),
  ].map((f) => fs.readFile("node_modules/" + f + "/LICENSE", "utf8")),
);
assets["/fonts.txt"] = [
  "text/plain",
  Buffer.from(licenses.join("\n\n")).toString("base64"),
];
await fs.writeFile(
  "src/assets.generated.ts",
  "const assets: Record<string,[string,string]>=" +
    JSON.stringify(assets) +
    ";export default assets;\n",
);
await fs.rm("dist", { recursive: true, force: true });
await fs.mkdir("dist/.openai", { recursive: true });
if (await fs.stat(".openai/hosting.json").catch(() => null))
  await fs.copyFile(".openai/hosting.json", "dist/.openai/hosting.json");
await fs.cp("drizzle", "dist/.openai/drizzle", { recursive: true });
await build({
  entryPoints: ["src/index.ts"],
  outfile: "dist/server/index.js",
  format: "esm",
  bundle: true,
  platform: "browser",
  conditions: ["workerd", "worker"],
  target: "es2022",
  minify: true,
});
console.log("Built reader and private MCP Worker.");
