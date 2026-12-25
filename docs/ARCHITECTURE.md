# Architecture and deployment

## Data flow

A Worker serves the reader and accepts MCP requests. The authenticated identity, client and scopes come from the request adapter. The shared service validates arguments in `src/contracts.ts` and executes the operation through `src/book.ts`. No language model runs inside the record service.

The hosted runtime uses Cloudflare D1 for SQLite records and R2 for private image bytes. This replaces the earlier local Durable Object prototype. The reader and agent see one database, and the managed Site can provision both bindings. No earlier hosted data is assumed or imported. A local test database or a standalone Worker has its own records.

| Entry point | Identity boundary | Use |
| --- | --- | --- |
| `src/index.ts` | Site gateway supplies the verified site-scoped user ID | Private Site only |
| `src/cloudflare.ts` | Cloudflare Access or Google OpenID Connect for identity, delegated OAuth for MCP | Separate, self-managed Worker |
| `src/local.ts` | Loopback reader, random local MCP bearer token | Development |
| `src/test-worker.ts` | Synthetic test identities | Isolated test bundle only |

Never put the Site entrypoint behind a generic HTTP server that accepts arbitrary identity headers. The standalone Worker rejects missing configuration and incorrect origins. Development and test workers must remain on loopback.

## Record and consistency

A shelf has one active volume. Page numbers are assigned in save order within a volume. A delayed draft retains the capture date. Trash reserves its page number so bookmarks and links remain meaningful on restore. Each edit appends an immutable revision with text, claimed authorship, topics, source metadata, image reference and client. Source identifiers are deterministic within the account. The connections between pages are explicit.

The service plans mutations against a shelf version. A single D1 batch advances that version conditionally, changes the rows, updates FTS5 and writes a durable receipt. The version constraint aborts the batch if another writer won. The service then rereads and retries with the same key. Draft approval validates the capture and all selected revisions first. A retry with changed arguments fails. Queries check the version before returning a multi-step result.

Search uses token prefixes over saved text, source fields and topics. It also accepts explicit topic, kind, volume, status and bookmark filters. Drafts and trash appear only when requested. Retrieval returns stored records, without semantic ranking or automatic links.

## Portability and retention

The archive includes saved pages, prior revisions of those pages, sources, links and referenced images. The browser stitches together bounded `export_book` responses at the same shelf revision. A concurrent edit stops that export. JSON and MCP contain image IDs. The ZIP contains the bytes. The sample, drafts and trash are excluded. Archives contain personal data in plaintext, so store them privately.

The current reader shows the last 100 revisions of a page. Older revisions can be read individually. Very large histories exceeding the single-page export response limit need individual retrieval. The browser assembles ZIPs in memory. A large photo collection may need a desktop browser. Attachments are uploaded before a revision is saved. A failed save can leave an unreferenced upload. Trash, discarded drafts, receipts and earlier images have no automatic erasure policy. There is no permanent purge or automatic archive import yet.

## Private Site

Use a private Site with `DB`, `BUCKET` and the `mcp` capability. The project-specific hosting manifest belongs to the private source repository. Build with `npm run build` to generate `dist/server/index.js` plus the schema migrations under `dist/.openai/drizzle`. Deploy through the Site's own publishing workflow, which applies migrations. Append new numbered SQL migrations after release.

The server supports stateless JSON-RPC discovery, listing and calling at `POST /mcp`. Site access is checked by the gateway. Each data call also requires an authenticated owner. Browser requests require a same-origin custom header. Attachments are scoped to that owner. User Markdown is sanitized before rendering. No remote images are loaded from Markdown.

## Separate Cloudflare account

The standalone Worker uses one HTTPS origin for the reader, the authorization server and the MCP resource. It has its own records. Deploy only `src/cloudflare.ts` to that origin.

1. Run `npm ci`, `npm run check` and `npx wrangler login`.
2. Create a D1 database, a private R2 bucket and an OAuth KV namespace. Set the corresponding identifiers in a private copy of `wrangler.jsonc`. Keep the Worker name aligned with the intended hostname. Use `workers_dev: true` for a workers.dev deployment. Keep preview URLs disabled. Set `MCP_URL` to the exact HTTPS origin plus `/mcp`.
3. Run `npx wrangler d1 migrations apply DB --remote` and `npm run build`. If using a separate configuration file, specify it with `--config` for each Wrangler command.
4. Choose an identity provider below. Supply secrets through Worker bindings. Keep identity details, credentials, browser cookies, consent handles and tokens out of Git and request logs. Deploy with `npx wrangler deploy` after building. Missing identity configuration returns 503.
5. Check the live host. The public sample uses local example text and the signed-out session mode `preview`. Private API and image requests require a reader session. An unauthenticated MCP request should return 401 with a bearer challenge. The protected resource metadata at `/.well-known/oauth-protected-resource/mcp` names the exact resource, and `/.well-known/oauth-authorization-server` advertises PKCE, dynamic registration and client metadata documents.

### Cloudflare Access for one owner

Create a hostname-based, self-hosted Access application for **only** `<worker-host>/login`. Allow the owner’s exact email and select the Cloudflare identity provider. Leave the rest of the host reachable for OAuth discovery and transport. Set these Worker secrets.

| Binding | Value |
| --- | --- |
| `ACCESS_ISSUER` | Team origin such as `https://your-team.cloudflareaccess.com`, without a trailing slash |
| `ACCESS_AUD` | The Access application's audience tag |
| `OWNER_EMAIL` | The email allowed in the Access policy |

The Worker verifies the signed Access assertion, issuer, audience, expiry, subject and owner email on every login. A partial configuration fails closed. Reader links retain the requested volume and page through sign-in. The reader and OAuth grants use the same Access subject. The reader holds a secure HTTP-only cookie with a seven-day server-side session. An MCP approval is bound to a short-lived browser transaction. The Worker validates its cookie and state after the sign-in redirect before completing the code flow. A consent form submitted from a different origin is rejected.

### Google OpenID Connect

For the alternative Google flow, leave all three Access settings unset and remove any Access rule on `/login`. Register the origin plus `/callback` as the callback, restrict the intended users on Google's side and supply `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. An identity-provider change creates a different shelf because the account key includes the verified provider and subject.

### Client permissions

Reading is required. Drafts, writing, export, trash and ongoing access are separate choices. Only granted tools appear during discovery. Refresh tokens require `offline_access`. The reader can list and revoke its owner's grants. A browser logout leaves separate MCP grants intact. The software has no public onboarding controls or permanent account deletion workflow.

## Verification

`npm run check` covers both transport adapters, scoped discovery, cross-account isolation, missing credentials, origin validation, idempotency, concurrent writes, lost responses, rollback, partial selection, full-text retrieval, history, page rollover, bookmarks, trash and restore, stable export pagination, upload ownership and persistence across local runtime restarts. The Access tests use a local signing key, a simulated JWKS endpoint and an isolated production bundle. They cover owner validation, rejected form origins, browser-bound consent, refresh, revocation and a shared viewer/MCP page. Tests use synthetic data and never modify a deployed account.
