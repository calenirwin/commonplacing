import { createRemoteJWKSet, jwtVerify } from "jose";

export interface AccessSettings {
  ACCESS_ISSUER?: string;
  ACCESS_AUD?: string;
  OWNER_EMAIL?: string;
}

export function usesAccess(env: AccessSettings) {
  return !!(env.ACCESS_ISSUER || env.ACCESS_AUD || env.OWNER_EMAIL);
}
export function accessConfigured(env: AccessSettings) {
  return !!(
    env.ACCESS_AUD &&
    env.OWNER_EMAIL &&
    /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(
      env.ACCESS_ISSUER || "",
    )
  );
}

let verifier: ReturnType<typeof createRemoteJWKSet> | undefined;
let lastIssuer: string | undefined;

// Only /login is behind Access. Verify the assertion here even if the edge
// policy is removed. Never derive an identity from an email header.
export async function accessOwner(req: Request, env: AccessSettings) {
  const jwt = req.headers.get("Cf-Access-Jwt-Assertion");
  if (!jwt || !accessConfigured(env)) return null;
  const issuer = env.ACCESS_ISSUER!;
  if (!verifier || lastIssuer !== issuer) {
    verifier = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
    lastIssuer = issuer;
  }
  const { payload } = await jwtVerify(jwt, verifier, {
    algorithms: ["RS256"],
    issuer,
    audience: env.ACCESS_AUD!,
    requiredClaims: ["exp", "sub", "email"],
  });
  if (
    !payload.sub ||
    typeof payload.email !== "string" ||
    payload.email.toLowerCase() !== env.OWNER_EMAIL!.toLowerCase()
  )
    return null;
  return "access-" + encodeURIComponent(payload.sub);
}
