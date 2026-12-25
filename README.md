# Commonplacing

Keep a private book of passages, questions and observations. Save a thought from a conversation, then open the same page on your phone or at your desk. The reader and Model Context Protocol (MCP) server share one set of records per signed-in reader.

## Use your book

Open the blue notebook to resume reading, use the grid for the shelf or contents, and press + to write. The wordmark takes you home. On a phone, use the back arrow in the reader to see the list. *My notes* is a public sample on the standalone Worker. Sign in to open your private shelf. The sample never enters a search of your own books, an export or an MCP response.

- **Write** with the pen or press `N`. Choose **Done** or press `Cmd/Ctrl + Enter`. Your first note opens on page 1 of your own book.
- **Read** by choosing a note, using the arrows or swiping. Select the book icon or **More → Book view** to read a paper spread. Tap the title under the book for contents or a page number to jump. The layout button restores the list.
- **Find** with the magnifying glass, `/` or `Cmd/Ctrl + K`. Filter by book or kind. The list filter shows bookmarked notes.
- **Edit** by tapping the text. The editor toolbar opens photos, topics, source, note type and Markdown preview. Use `==double equals==` for highlights. Each note can include one JPG, PNG or WebP up to 5 MB.
- **Revisit** a note with the bookmark button. **More** has a private page link, revision history, links between notes and trash. In Book view, use the page menu.
- **Organize** from the grid or **More → Library**. The library includes drafts, recovery and export. A book holds 96 pages by default. A full book continues in a new volume.
- **Customize** the typeface, text size and theme under **More → Appearance**. Switch to Book view to change the paper.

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

A [standalone Cloudflare deployment](docs/ARCHITECTURE.md#separate-cloudflare-account) supplies a public HTTPS endpoint with private books for [ChatGPT](https://developers.openai.com/plugins/deploy/connect-chatgpt), [Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) and [Gemini](https://support.google.com/gemini/answer/17209137). The managed Site, local server and Cloudflare deployment each keep separate records.

1. Open **More → MCP connector** or visit `/#connect` on your Worker. Copy the server URL ending in `/mcp`.
2. In [ChatGPT Plugins](https://chatgpt.com/plugins), choose **+ → Add custom MCP server**. Use a distinct name if you already have the managed Site. Enter the URL, use OAuth, review the connection and create the plugin.
3. Verify the client and return domain. Choose **Select all** for all 18 tools and refresh tokens, or grant a subset. Select **Allow access** and use the same account as the viewer.
4. In a new conversation, select the plugin with `@` and ask “Show me my Commonplacing books.” Check the title and page count against the reader.

To revoke a client, open **More → MCP connector → Connected apps** and disconnect it. Signing out of the reader ends the reader session only. Your identity provider may still have an active browser session.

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

The reader uses Source Serif 4, DM Sans and Caveat. Fonts and their licenses are served locally, with the license text available at `/fonts.txt`. The cover uses an original blue notebook render. No analytics or external image fetches are required.
