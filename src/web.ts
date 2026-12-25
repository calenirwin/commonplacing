import { imageKey } from "./book";
import { id, type ToolName, scopes } from "./contracts";
import { invoke, type BookEnv } from "./mcp";
import assets from "./assets.generated";
const headers = {
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy":
    "default-src 'none'; img-src 'self' blob: data:; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "Cross-Origin-Resource-Policy": "same-origin",
};
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers });
const error = (message: string, status: number) =>
  json({ ok: false, message }, status);
const maxImage = 5 * 1024 * 1024;
function isImage(b: Uint8Array, type: string) {
  const match = (...s: number[]) => s.every((v, i) => b[i] === v);
  if (type === "image/jpeg") return match(255, 216, 255);
  if (type === "image/png") return match(137, 80, 78, 71, 13, 10, 26, 10);
  return (
    type === "image/webp" &&
    match(82, 73, 70, 70) &&
    String.fromCharCode(...b.slice(8, 12)) === "WEBP"
  );
}
export async function web(
  req: Request,
  env: BookEnv,
  owner: string | null,
  mode: "site" | "local" | "oauth",
) {
  const url = new URL(req.url),
    path = url.pathname;
  if (req.method === "GET" && Object.hasOwn(assets, path)) {
    const [type, data] = assets[path];
    return new Response(
      Uint8Array.from(atob(data), (x) => x.charCodeAt(0)),
      {
        headers: {
          ...headers,
          "Content-Type": type,
          "Cache-Control":
            path === "/"
              ? "private, no-store"
              : /\.(?:woff2|svg|webp)$/.test(path)
                ? "public, max-age=86400"
                : "private, no-cache",
        },
      },
    );
  }
  if (
    !owner &&
    mode === "oauth" &&
    path === "/api/session" &&
    req.method === "GET"
  )
    return json({ ok: true, mode: "preview" });
  if (!owner) return error("Sign in to open your book.", 401);
  if (req.method === "GET" && path === "/api/session")
    return json({ ok: true, mode });
  if (req.method === "GET" && path.startsWith("/images/") && env.BUCKET) {
    const item = path.slice(8);
    if (!id.safeParse(item).success) return error("Image missing.", 404);
    const object = await env.BUCKET.get(imageKey(owner, item));
    if (!object) return error("Image missing.", 404);
    return new Response(object.body, {
      headers: {
        ...headers,
        "Content-Type":
          object.httpMetadata?.contentType ?? "application/octet-stream",
      },
    });
  }
  if (req.method !== "POST" || !path.startsWith("/api/"))
    return error("Not found", 404);
  if (
    req.headers.get("x-commonplacing") !== "reader" ||
    req.headers.get("sec-fetch-site") === "cross-site" ||
    (req.headers.has("Origin") && req.headers.get("Origin") !== url.origin)
  )
    return error("Open this book directly to continue.", 403);
  const type = req.headers.get("content-type")?.split(";")[0] ?? "";
  if (path === "/api/image") {
    if (!env.BUCKET) return error("Image storage is unavailable.", 503);
    if (Number(req.headers.get("content-length")) > maxImage)
      return error("Images can be up to 5 MB.", 413);
    const image = new Uint8Array(await req.arrayBuffer());
    if (image.byteLength > maxImage || !isImage(image, type))
      return error("Choose a PNG, JPG or WebP up to 5 MB.", 400);
    const image_id = crypto.randomUUID();
    await env.BUCKET.put(imageKey(owner, image_id), image, {
      httpMetadata: { contentType: type },
    });
    return json({ ok: true, image_id });
  }
  if (type !== "application/json") return error("Expected JSON.", 415);
  if (Number(req.headers.get("content-length")) > 1800000)
    return error("Request too large.", 413);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return error("Invalid JSON.", 400);
  }
  try {
    const result = await invoke(
      env,
      { owner, client: "reader", scopes },
      path.slice(5) as ToolName,
      body,
    );
    return json(
      result,
      result.ok ? 200 : result.code === "revision_conflict" ? 409 : 400,
    );
  } catch {
    return error(
      "Could not reach your book. Retry with the same details.",
      503,
    );
  }
}
