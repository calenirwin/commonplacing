# Commonplacing

Keep a private book of passages, questions and observations. Save a thought from a conversation, then open the same page on your phone or at your desk. The reader and Model Context Protocol (MCP) server share one set of records per signed-in reader.

## Use your book

The illustrated *Field Notes* sample stays separate from personal entries. Choose **New entry** or ask a connected agent to save an observation. The first save goes to page 1 of your own book.

> Save this exact observation in Commonplacing and give me the page link. “I remember where a sentence was on the page long after I’ve forgotten its words.” Tag it reading.

> Stage the passage on page 42 and my response as two drafts. Show me both before saving.

> Find my notes on memory. Include the source of each quotation, then show me how my thinking has changed.

Use **Bookshelf** to start a volume, reopen a book or edit the open book. A volume holds 96 pages by default. Each saved entry has its own page, and long entries scroll. Saving into a full current volume starts a continuation. Set a different default for agent captures under **Edit book**.

- Turn pages with the side controls, arrow keys or a swipe. Select the page counter to jump.
- Press `N` to write. Use `/` or `Cmd/Ctrl + K` to search. The index, bookmarks and topic labels open lists of pages.
- Use Markdown for headings, quotes, links, lists and checkboxes. Wrap words in `==double equals==` to highlight them. Add one JPG, PNG or WebP of up to 5 MB per revision in the editor.
- Choose plain, dotted, ruled or grid paper. Type size, typeface, reading position and desk lighting are device preferences.
- Use the page menu for revision history, links and recoverable trash. Open the main menu to download Markdown, JSON or a ZIP with text, metadata and images.

## Run locally

Use Node.js 24 and npm. No cloud account is needed for the local book.

```sh
npm ci
npm run dev
```

Open [the reader](http://127.0.0.1:8787/). Local records and uploads persist in `.wrangler/commonplacing/state`. The reader assumes a trusted local machine. Never expose the development server through a tunnel or deploy its entrypoint.

For a local Streamable HTTP client, use `http://127.0.0.1:8787/mcp` with a bearer token read from `.wrangler/commonplacing/mcp-token`. The first run creates this file with private permissions. Keep it out of Git, screenshots and chat. This is one local book, independent of the hosted Site.

```sh
npm run check
```

This type-checks the Worker code, builds the reader, dry-runs both Wrangler bundles, and tests the MCP, D1 and R2 integration in isolated Workers runtimes. It performs no deployment.

## Hosted connections

The private ChatGPT Site uses its own Commonplacing plugin. Select it in ChatGPT or Codex. If needed, find it in **Plugins → Personal → Created by you** and install or connect. Try asking for the shelf before saving. A new chat may be necessary to refresh tools. The plugin handles authentication through the Site.

An independent Cloudflare Worker can support other OAuth clients. See [deployment and architecture](docs/ARCHITECTURE.md) for the separate trust boundaries. Publishing the code to GitHub does not expose the hosted database or automatically update the running Site.

## MCP operations

| Intent | Tools |
| --- | --- |
| Keep one observation now | `save` |
| Select material for review | `capture`, `commit`, `discard` |
| Find or revisit pages | `shelf`, `contents`, `search`, `read`, `revisit` |
| Maintain the book | `revise`, `bookmark`, `link`, `unlink` |
| Manage volumes | `create_volume`, `edit_volume` |
| Recover or take a copy | `trash`, `restore`, `export_book` |

Every write takes a unique `key`. Reuse it with the same arguments if a response is lost. A receipt includes the saved entry ID, volume and page. The [agent instructions](skills/commonplacing/SKILL.md) cover attribution and selective capture.

The reader uses Source Serif 4, DM Sans and Caveat. Fonts and their licenses are served locally, with the license text available at `/fonts.txt`. The sample includes an original generated chickadee illustration. No analytics or external image fetches are required.
