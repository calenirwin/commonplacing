# Commonplacing

Keep a private book of passages, questions and observations. Save a thought from a conversation, then open the same page on your phone or at your desk. The reader and Model Context Protocol (MCP) server share one set of records per signed-in reader.

## Use your book

Tap the pen or press `N` to start a note. Choose **Done** or press `Cmd/Ctrl + Enter` to save. The illustrated *Field Notes* sample stays separate. Your first note opens on page 1 of your own book.

- **Read** with the arrows or swipe. Tap the book title for the chronological list and bookmarks. Tap a page number to jump.
- **Find** a note with the magnifying glass, `/` or `Cmd/Ctrl + K`. Use the filter icon to narrow the results.
- **Edit** by tapping a note. The editor toolbar opens photos, topics, source, note type and Markdown preview. Use `==double equals==` for highlights. Each note can include one JPG, PNG or WebP up to 5 MB.
- **Bookmark** from the page menu. A ribbon marks the page. That menu also has topic links, a private link to the page, revision history and trash.
- **Organize** by tapping the wordmark to open the bookshelf. A book holds 96 pages by default. Long notes scroll within their page. A full current book continues in a new volume.
- **Customize** under **More → Appearance**. Choose the paper, typeface, text size and theme. **More** also opens drafts, exports and the MCP connector.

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

Open **More → MCP connector** and choose a client. In the private ChatGPT Site, select Commonplacing in ChatGPT Plugins or Codex. If needed, find it under **Plugins → Personal → Created by you**. Ask “Show me my Commonplacing books” to test the connection.

A separate [Cloudflare deployment](docs/ARCHITECTURE.md#separate-cloudflare-account) supplies an HTTPS MCP URL for [ChatGPT](https://developers.openai.com/plugins/deploy/connect-chatgpt), [Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) and [Gemini](https://support.google.com/gemini/answer/17209137). Copy the URL from that deployment’s MCP connector panel. Sign in with the same Google account for the reader and each client. This deployment has its own books. The private Site and local development instance each keep separate data.

Example requests for a connected client

> Save this exact observation in Commonplacing and give me the page link. “I remember where a sentence was on the page long after I’ve forgotten its words.” Tag it reading.

> Stage the passage on page 42 and my response as two drafts. Show me both before saving.

> Find my notes on memory. Include the source of each quotation, then show me how my thinking has changed.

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
