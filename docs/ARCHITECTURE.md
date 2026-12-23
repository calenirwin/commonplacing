# Architecture and deployment

## Data flow

A Worker serves the reader and accepts MCP requests. The authenticated identity, client and scopes come from the request adapter. The shared service validates arguments in `src/contracts.ts` and executes the operation through `src/book.ts`. No language model runs inside the record service.

The hosted runtime uses Cloudflare D1 for SQLite records and R2 for private image bytes. This replaces the earlier local Durable Object prototype. The reader and agent see one database, and the managed Site can provision both bindings. No earlier hosted data is assumed or imported. A local test database or a standalone Worker has its own records.

| Entry point | Identity boundary | Use |
| --- | --- | --- |
| `src/index.ts` | Site gateway supplies the verified site-scoped user ID | Private Site only |
| `src/cloudflare.ts` | Google OpenID Connect for the browser and delegated OAuth for MCP | Separate, self-managed Worker |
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

These steps are optional for a self-managed instance. They do not transfer notes from a managed Site. You will need an account, an HTTPS hostname and a Google web OAuth client.

1. Run `npm ci`, `npm run check` and `npx wrangler login`.
2. Create a D1 database, an R2 bucket with public access disabled, and a KV namespace for OAuth. Set the corresponding identifiers in a private copy of `wrangler.jsonc`. The sample names are `commonplacing` and `commonplacing-images`. Keep `main` set to `src/cloudflare.ts`.
3. Configure the intended hostname or your workers.dev route and set `MCP_URL` to that exact HTTPS origin plus `/mcp`. Register that origin plus `/callback` as the Google callback. Restrict sign-in to your intended test users during staging.
4. Run `npx wrangler d1 migrations apply DB --remote`. Build the assets with `npm run build`. Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` into Wrangler secrets. Never put them in the source.
5. Deploy using `npx wrangler deploy`. Check sign-in, logout, consent, registration, discovery, token renewal and revocation on the real host before relying on it. The automated checks cover missing configuration, discovery and unauthorized access. They do not contact Google.

The browser and MCP adapters derive the same account key from Google's verified subject. Browser sessions use a secure HTTP-only cookie and a time-limited server-side record. Agent grants use the Workers OAuth provider with separate permissions for reading, drafts, writing, trash and export. No operator access reviews, rate limits for public onboarding, or account deletion workflow are supplied. Keep this instance private until those policies are in place.

## Verification

`npm run check` covers both transport adapters, scoped discovery, cross-account isolation, missing credentials, origin validation, idempotency, concurrent writes, lost responses, rollback, partial selection, full-text retrieval, history, page rollover, bookmarks, trash and restore, stable export pagination, upload ownership and persistence across local runtime restarts. Tests use synthetic data and never modify a deployed account.
