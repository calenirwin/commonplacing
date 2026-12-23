import { contracts, type Input, type ToolName } from "./contracts";
import type { BookEnv } from "./mcp";

type Json = Record<string, unknown>;
type Row = {
  entry_id: string;
  capture_id: string;
  kind: string;
  status: string;
  revision: number;
  created_at: string;
  updated_at: string;
  volume: number | null;
  page: number | null;
  bookmarked: number;
  body: string;
  authorship: string;
  source_id: string | null;
  source: string | null;
  topics: string;
  image_id: string | null;
  revision_at: string;
  client_id: string;
};
type Volume = {
  volume: number;
  title: string;
  cover: string;
  paper: string;
  capacity: number;
  created_at: string;
  pages: number;
  saved: number;
};
type Link = {
  id: string;
  from_entry: string;
  to_entry: string;
  kind: string;
  note: string | null;
  created_at: string;
};
const columns =
  "e.id AS entry_id,e.capture_id,e.kind,e.status,r.revision,e.created_at,e.updated_at,e.volume,e.page,e.bookmarked,r.body,r.authorship,r.source_id,r.source,r.topics,r.image_id,r.revision_at,r.client_id";
const join =
  " FROM entries e JOIN revisions r ON e.id=r.entry_id AND e.owner=r.owner";
const current = join + " AND r.revision=e.revision";
const view = (e: Row) => ({
  ...e,
  bookmarked: !!e.bookmarked,
  topics: JSON.parse(e.topics) as string[],
  source: e.source ? JSON.parse(e.source) : null,
});
type Entry = ReturnType<typeof view>;
const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
const blank = (n = 1): Volume => ({
  volume: n,
  title: "Commonplace Book",
  cover: "forest",
  paper: "dotted",
  capacity: 96,
  created_at: now(),
  pages: 0,
  saved: 0,
});
class DomainError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
function fail(code: string, message: string): never {
  throw new DomainError(code, message);
}
function canonical(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  return (
    "{" +
    Object.entries(v)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, x]) => JSON.stringify(k) + ":" + canonical(x))
      .join(",") +
    "}"
  );
}
async function digest(v: unknown) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonical(v)),
  );
  return Array.from(new Uint8Array(hash), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
const bytes = (v: unknown) =>
  new TextEncoder().encode(JSON.stringify(v)).length;
export const imageKey = (owner: string, id: string) =>
  "images/" + encodeURIComponent(owner) + "/" + id;
export class Book {
  private writes: D1PreparedStatement[] = [];
  private version = 0;
  private active = 1;
  constructor(
    private env: BookEnv,
    private owner: string,
  ) {}
  private stmt(sql: string, ...args: unknown[]) {
    return this.env.DB.prepare(sql).bind(this.owner, ...args);
  }
  private queue(sql: string, ...args: unknown[]) {
    this.writes.push(this.stmt(sql, ...args));
  }
  private async rows<T>(sql: string, ...args: unknown[]): Promise<T[]> {
    return (await this.stmt(sql, ...args).all<T>()).results;
  }
  private async state() {
    const state = await this.stmt(
      "SELECT version,active FROM shelves WHERE owner=?",
    ).first<{ version: number; active: number }>();
    return state ?? { version: 0, active: 1 };
  }
  private async volumes() {
    const books = await this
      .rows<Volume>(`SELECT v.volume,v.title,v.cover,v.paper,v.capacity,v.created_at,coalesce(max(e.page),0) AS pages,
    count(CASE WHEN e.status='saved' THEN 1 END) AS saved FROM volumes v LEFT JOIN entries e ON e.owner=v.owner AND e.volume=v.volume
    WHERE v.owner=? GROUP BY v.volume ORDER BY v.volume`);
    return books.length ? books : [blank()];
  }
  private async entry(id: string, trash = false) {
    const e = await this.stmt(
      "SELECT " + columns + current + " WHERE e.owner=? AND e.id=?",
      id,
    ).first<Row>();
    if (!e || e.status === "discarded" || (!trash && e.status === "trashed"))
      fail("not_found", "Entry not found.");
    return view(e);
  }
  private async sourceId(source: unknown) {
    if (!source) return null;
    const hex = await digest([this.owner, source]);
    return [
      hex.slice(0, 8),
      hex.slice(8, 12),
      "4" + hex.slice(13, 16),
      "8" + hex.slice(17, 20),
      hex.slice(20, 32),
    ].join("-");
  }
  private async revision(e: Entry) {
    if (
      e.image_id &&
      !(await this.env.BUCKET?.head(imageKey(this.owner, e.image_id)))
    )
      fail("not_found", "Upload an image to this account first.");
    e.source_id = await this.sourceId(e.source);
    this.queue(
      `INSERT INTO revisions(owner,entry_id,revision,body,authorship,topics,source_id,source,image_id,revision_at,client_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      e.entry_id,
      e.revision,
      e.body,
      e.authorship,
      JSON.stringify(e.topics),
      e.source_id,
      e.source ? canonical(e.source) : null,
      e.image_id,
      e.revision_at,
      e.client_id,
    );
  }
  private index(e: Entry, replace = false) {
    if (replace)
      this.queue(
        "DELETE FROM entry_fts WHERE owner=? AND entry_id=?",
        e.entry_id,
      );
    if (e.status === "saved")
      this.queue(
        "INSERT INTO entry_fts(owner,entry_id,body,source,topics) VALUES(?,?,?,?,?)",
        e.entry_id,
        e.body,
        e.source ? Object.values(e.source).join(" ") : "",
        e.topics.join(" "),
      );
  }
  private addVolume(v: Volume) {
    this.queue(
      "INSERT OR IGNORE INTO volumes VALUES(?,?,?,?,?,?,?)",
      v.volume,
      v.title,
      v.cover,
      v.paper,
      v.capacity,
      v.created_at,
    );
  }
  private activate(n: number) {
    this.queue("UPDATE shelves SET active=?2 WHERE owner=?1", n);
    this.active = n;
  }
  private async allocator(target?: number) {
    const vs = await this.volumes();
    let v = vs.find((b) => b.volume === (target ?? this.active));
    if (!v) fail("not_found", "Volume not found.");
    let next = vs.at(-1)!.volume + 1;
    return () => {
      if (v!.pages >= v!.capacity) {
        if (target !== undefined && target !== this.active)
          fail("volume_full", "This volume is full. Choose a different book.");
        v = { ...v!, volume: next++, created_at: now(), saved: 0, pages: 0 };
        this.addVolume(v);
        this.activate(v.volume);
      }
      return { volume: v!.volume, page: ++v!.pages };
    };
  }
  async invoke(tool: ToolName, raw: unknown, client: string): Promise<Json> {
    const parsed = contracts[tool].safeParse(raw);
    if (!parsed.success)
      return {
        ok: false,
        code: "invalid_input",
        message: parsed.error.issues
          .map((i) => i.path.join(".") + " " + i.message)
          .join(", ")
          .slice(0, 500),
      };
    const v = parsed.data;
    const hash = "key" in v ? await digest(v) : "";
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        this.writes = [];
        const state = await this.state();
        this.version = state.version;
        this.active = state.active;
        if (!("key" in v)) {
          const result = await this.query(tool, v);
          if ((await this.state()).version !== this.version) continue;
          return { ok: true, ...result, book_revision: this.version };
        }
        const seen = await this.stmt(
          "SELECT tool,hash,result FROM receipts WHERE owner=? AND key=?",
          v.key,
        ).first<{ tool: string; hash: string; result: string }>();
        if (seen) {
          if (seen.tool !== tool || seen.hash !== hash)
            fail(
              "idempotency_conflict",
              "This key belongs to another operation.",
            );
          return JSON.parse(seen.result);
        }
        // D1 batches commit atomically. A stale plan deliberately violates the named
        // CHECK constraint so none of its writes (including the receipt) survive.
        this.queue("INSERT OR IGNORE INTO shelves(owner) VALUES(?)");
        this.queue(
          "UPDATE shelves SET version=CASE WHEN version=?2 THEN version+1 ELSE -1 END WHERE owner=?1",
          this.version,
        );
        if (!this.version) this.addVolume(blank());
        const response = {
          ok: true,
          ...(await this.mutate(tool, v, client)),
          book_revision: this.version + 1,
        };
        if (bytes(response) > 1600000)
          fail("too_large", "Split this selection into smaller batches.");
        this.queue(
          "INSERT INTO receipts VALUES(?,?,?,?,?)",
          v.key,
          tool,
          hash,
          JSON.stringify(response),
        );
        await this.env.DB.batch(this.writes);
        return response;
      } catch (e) {
        if (String(e).includes("CHECK constraint failed: serialized")) continue;
        if (e instanceof DomainError) {
          if ((await this.state()).version !== this.version) continue;
          return { ok: false, code: e.code, message: e.message };
        }
        throw e;
      }
    }
    return {
      ok: false,
      code: "busy",
      message: "Another write is in progress. Retry with the same key.",
    };
  }
  private async mutate(
    tool: ToolName,
    input: unknown,
    client: string,
  ): Promise<Json> {
    const at = now();
    if (tool === "create_volume") {
      const v = input as Input<"create_volume">;
      const b = {
        ...blank((await this.volumes()).at(-1)!.volume + 1),
        title: v.title,
        cover: v.cover,
        paper: v.paper,
        capacity: v.capacity,
      };
      this.addVolume(b);
      this.activate(b.volume);
      return { volume: b };
    }
    if (tool === "edit_volume") {
      const v = input as Input<"edit_volume">;
      const b = (await this.volumes()).find((b) => b.volume === v.volume);
      if (!b) fail("not_found", "Volume not found.");
      if (v.capacity !== undefined && v.capacity < b.pages)
        fail(
          "invalid_input",
          "The limit is smaller than the number of used pages.",
        );
      b.title = v.title ?? b.title;
      b.cover = v.cover ?? b.cover;
      b.paper = v.paper ?? b.paper;
      b.capacity = v.capacity ?? b.capacity;
      this.queue(
        "UPDATE volumes SET title=?2,cover=?3,paper=?4,capacity=?5 WHERE owner=?1 AND volume=?6",
        b.title,
        b.cover,
        b.paper,
        b.capacity,
        b.volume,
      );
      if (v.set_active) this.activate(b.volume);
      return { volume: b, active: this.active };
    }
    if (tool === "capture" || tool === "save") {
      const save = tool === "save" ? (input as Input<"save">) : null;
      const items = save ? [save.entry] : (input as Input<"capture">).entries;
      const allocate = save ? await this.allocator(save.volume) : null;
      const capture_id = uuid(),
        status = save ? "saved" : "draft",
        entries: Entry[] = [];
      for (const x of items) {
        const e: Entry = {
          entry_id: uuid(),
          capture_id,
          kind: x.kind,
          status,
          revision: 1,
          created_at: at,
          updated_at: at,
          ...(allocate ? allocate() : { volume: null, page: null }),
          bookmarked: false,
          body: x.body,
          authorship: x.authorship,
          source_id: null,
          source: x.source ?? null,
          topics: x.topics,
          image_id: x.image_id ?? null,
          revision_at: at,
          client_id: client,
        };
        this.queue(
          "INSERT INTO entries VALUES(?,?,?,?,?,1,?,?,?,?,0)",
          e.entry_id,
          capture_id,
          e.kind,
          e.status,
          at,
          at,
          e.volume,
          e.page,
        );
        await this.revision(e);
        this.index(e);
        entries.push(e);
      }
      return {
        capture_id,
        status,
        ...(save ? { entry: entries[0] } : { entries }),
      };
    }
    if (tool === "commit") {
      const v = input as Input<"commit">;
      if (new Set(v.entries.map((x) => x.entry_id)).size !== v.entries.length)
        fail("invalid_input", "Duplicate selection.");
      const drafts = await this.rows<Row>(
        "SELECT " +
          columns +
          current +
          " WHERE e.owner=? AND e.capture_id=? AND e.status='draft'",
        v.capture_id,
      );
      const allocate = await this.allocator(v.volume);
      const entries = v.entries.map((x) => {
        const row = drafts.find((d) => d.entry_id === x.entry_id);
        if (!row || row.revision !== x.revision)
          fail(
            "revision_conflict",
            "Draft selection changed. Review before committing.",
          );
        const e = {
          ...view(row),
          ...allocate(),
          status: "saved",
          updated_at: at,
        };
        this.queue(
          "UPDATE entries SET volume=?2,page=?3,status='saved',updated_at=?4 WHERE owner=?1 AND id=?5",
          e.volume,
          e.page,
          at,
          e.entry_id,
        );
        this.index(e);
        return e;
      });
      return { capture_id: v.capture_id, status: "saved", entries };
    }
    if (tool === "discard") {
      const v = input as Input<"discard">;
      const found = await this.rows<{ id: string; status: string }>(
        "SELECT id,status FROM entries WHERE owner=? AND capture_id=?",
        v.capture_id,
      );
      const discarded = found
        .filter(
          (x) => x.status === "draft" && (!v.entry_id || v.entry_id === x.id),
        )
        .map((x) => x.id);
      if (!found.length || (v.entry_id && !discarded.length))
        fail("not_found", "Draft not found.");
      for (const id of discarded)
        this.queue(
          "UPDATE entries SET status='discarded',updated_at=?2 WHERE owner=?1 AND id=?3",
          at,
          id,
        );
      return { capture_id: v.capture_id, discarded };
    }
    if (tool === "revise") {
      const v = input as Input<"revise">,
        e = await this.entry(v.entry_id);
      if (e.revision !== v.expected_revision)
        fail("revision_conflict", "Entry changed. Reopen it before editing.");
      if (e.kind === "quotation" && v.authorship === "agent")
        fail("invalid_input", "Generated text is not a quotation.");
      e.body = v.body;
      e.authorship = v.authorship;
      e.topics = v.topics ?? e.topics;
      e.revision++;
      if (v.source !== undefined) e.source = v.source;
      if (v.image_id !== undefined) e.image_id = v.image_id;
      e.client_id = client;
      e.revision_at = at;
      e.updated_at = at;
      await this.revision(e);
      this.queue(
        "UPDATE entries SET revision=?2,updated_at=?3 WHERE owner=?1 AND id=?4",
        e.revision,
        at,
        e.entry_id,
      );
      this.index(e, true);
      return { entry: e };
    }
    if (tool === "trash" || tool === "restore") {
      const v = input as Input<"trash">,
        e = await this.entry(v.entry_id, true);
      if (
        e.status !== (tool === "trash" ? "saved" : "trashed") ||
        e.revision !== v.expected_revision
      )
        fail("revision_conflict", "Entry changed. Review the page first.");
      e.status = tool === "trash" ? "trashed" : "saved";
      this.queue(
        "UPDATE entries SET status=?2,updated_at=?3 WHERE owner=?1 AND id=?4",
        e.status,
        at,
        e.entry_id,
      );
      this.index(e, true);
      return {
        entry_id: e.entry_id,
        status: e.status,
        volume: e.volume,
        page: e.page,
      };
    }
    if (tool === "bookmark") {
      const v = input as Input<"bookmark">,
        e = await this.entry(v.entry_id);
      if (e.status !== "saved") fail("invalid_input", "Bookmark a saved page.");
      this.queue(
        "UPDATE entries SET bookmarked=?2 WHERE owner=?1 AND id=?3",
        Number(v.bookmarked),
        v.entry_id,
      );
      return { entry_id: v.entry_id, bookmarked: v.bookmarked };
    }
    if (tool === "link") {
      const v = input as Input<"link">;
      const a = await this.entry(v.from_entry),
        b = await this.entry(v.to_entry);
      if (
        a.entry_id === b.entry_id ||
        a.status !== "saved" ||
        b.status !== "saved"
      )
        fail("invalid_input", "Link two different saved pages.");
      if (
        await this.stmt(
          "SELECT 1 FROM relationships WHERE owner=? AND from_entry=? AND to_entry=? AND kind=?",
          v.from_entry,
          v.to_entry,
          v.kind,
        ).first()
      )
        fail("already_exists", "These pages are already linked.");
      const r = {
        id: uuid(),
        from_entry: v.from_entry,
        to_entry: v.to_entry,
        kind: v.kind,
        note: v.note ?? null,
        created_at: at,
      };
      this.queue(
        "INSERT INTO relationships VALUES(?,?,?,?,?,?,?)",
        r.id,
        r.from_entry,
        r.to_entry,
        r.kind,
        r.note,
        at,
      );
      return { relationship: r };
    }
    if (tool === "unlink") {
      const v = input as Input<"unlink">;
      if (
        !(await this.stmt(
          "SELECT 1 FROM relationships WHERE owner=? AND id=?",
          v.relationship_id,
        ).first())
      )
        fail("not_found", "Link not found.");
      this.queue(
        "DELETE FROM relationships WHERE owner=? AND id=?",
        v.relationship_id,
      );
      return { removed: v.relationship_id };
    }
    return fail("invalid_tool", "Unknown write.");
  }
  private links(ids: string[]) {
    if (!ids.length) return [];
    const list = ids.map(() => "?").join(",");
    return this.rows<Link>(
      `SELECT l.id,l.from_entry,l.to_entry,l.kind,l.note,l.created_at FROM relationships l
    JOIN entries a ON l.owner=a.owner AND l.from_entry=a.id JOIN entries b ON l.owner=b.owner AND l.to_entry=b.id
    WHERE l.owner=? AND a.status='saved' AND b.status='saved' AND (l.from_entry IN (${list}) OR l.to_entry IN (${list})) ORDER BY l.created_at,l.id`,
      ...ids,
      ...ids,
    );
  }
  private async query(tool: ToolName, input: unknown): Promise<Json> {
    if (tool === "shelf") {
      const counts = await this.stmt(
        "SELECT count(CASE WHEN status='draft' THEN 1 END) drafts,count(CASE WHEN status='trashed' THEN 1 END) trashed FROM entries WHERE owner=?",
      ).first();
      return { ...counts, volumes: await this.volumes(), active: this.active };
    }
    if (tool === "contents") {
      const v = input as Input<"contents">;
      const entries = await this.rows<{ topics: string; bookmarked: number }>(
        `SELECT e.id AS entry_id,e.page,e.kind,e.created_at,e.bookmarked,e.revision,substr(r.body,1,160) AS excerpt,r.topics
    ` +
          current +
          " WHERE e.owner=? AND e.status='saved' AND e.volume=? ORDER BY e.page",
        v.volume,
      );
      return {
        entries: entries.map((r) => ({
          ...r,
          topics: JSON.parse(r.topics),
          bookmarked: !!r.bookmarked,
        })),
      };
    }
    if (tool === "search" || tool === "revisit") {
      const v =
        tool === "search"
          ? (input as Input<"search">)
          : contracts.search.parse({
              ...(input as Input<"revisit">),
              order: "oldest",
            });
      if (v.status !== "saved" && v.query.trim())
        fail(
          "invalid_input",
          "Only saved pages are indexed. List drafts or trash without a text query.",
        );
      const args: unknown[] = [v.status];
      let where = " WHERE e.owner=? AND e.status=?";
      if (v.volume) {
        where += " AND e.volume=?";
        args.push(v.volume);
      }
      if (v.kind) {
        where += " AND e.kind=?";
        args.push(v.kind);
      }
      if (v.topic) {
        where +=
          " AND EXISTS(SELECT 1 FROM json_each(r.topics) j WHERE lower(j.value)=lower(?))";
        args.push(v.topic);
      }
      if (v.bookmarked !== undefined) {
        where += " AND e.bookmarked=?";
        args.push(Number(v.bookmarked));
      }
      let from = current;
      const terms = v.query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 30) ?? [];
      if (v.query.trim() && !terms.length)
        return { entries: [], next_offset: null };
      if (terms.length) {
        from +=
          " JOIN entry_fts ON entry_fts.owner=e.owner AND entry_fts.entry_id=e.id";
        where += " AND entry_fts MATCH ?";
        args.push(terms.map((t) => '"' + t + '"*').join(" OR "));
      }
      const order =
        tool === "revisit"
          ? "e.updated_at,e.rowid"
          : v.order === "page"
            ? "e.volume,e.page"
            : v.order === "oldest"
              ? "e.created_at,e.rowid"
              : (terms.length && v.order === "relevance"
                  ? "bm25(entry_fts),"
                  : "") + "e.created_at DESC,e.rowid DESC";
      const found = await this.rows<Row>(
        "SELECT " +
          columns +
          from +
          where +
          " ORDER BY " +
          order +
          " LIMIT ? OFFSET ?",
        ...args,
        v.limit + 1,
        v.offset,
      );
      return {
        entries: found.slice(0, v.limit).map(view),
        next_offset: found.length > v.limit ? v.offset + v.limit : null,
      };
    }
    if (tool === "read") {
      const v = input as Input<"read">;
      const e = await this.entry(v.entry_id);
      let entry = e;
      if (v.revision && v.revision !== e.revision) {
        const r = await this.stmt(
          "SELECT " +
            columns +
            join +
            " WHERE e.owner=? AND e.id=? AND r.revision=?",
          e.entry_id,
          v.revision,
        ).first<Row>();
        if (!r) fail("not_found", "Revision not found.");
        entry = view(r);
      }
      const history = v.include_history
        ? (
            await this.rows<Row>(
              "SELECT " +
                columns +
                join +
                " WHERE e.owner=? AND e.id=? ORDER BY r.revision DESC LIMIT 100",
              e.entry_id,
            )
          )
            .reverse()
            .map(view)
        : undefined;
      return {
        entry,
        relationships: await this.links([e.entry_id]),
        ...(history ? { history, history_truncated: e.revision > 100 } : {}),
      };
    }
    if (tool === "export_book") {
      const v = input as Input<"export_book">;
      if (v.book_revision !== undefined && v.book_revision !== this.version)
        fail("revision_conflict", "Book changed during export. Start again.");
      const rows = await this.rows<Row>(
        "SELECT " +
          columns +
          current +
          " WHERE e.owner=? AND e.status='saved'" +
          (v.volume ? " AND e.volume=?" : "") +
          " ORDER BY e.volume,e.page LIMIT ? OFFSET ?",
        ...(v.volume ? [v.volume] : []),
        v.limit + 1,
        v.offset,
      );
      const entries = rows.slice(0, v.limit).map(view),
        ids = entries.map((e) => e.entry_id);
      const revisions = ids.length
        ? (
            await this.rows<Row>(
              "SELECT " +
                columns +
                join +
                " WHERE e.owner=? AND e.id IN (" +
                ids.map(() => "?").join(",") +
                ") ORDER BY e.volume,e.page,r.revision",
              ...ids,
            )
          ).map(view)
        : [];
      const sources = Array.from(
        new Map(
          revisions
            .filter((e) => e.source_id)
            .map((e) => [e.source_id, { source_id: e.source_id, ...e.source }]),
        ).values(),
      );
      const manifest = {
        schema_version: 2,
        book_revision: this.version,
        volumes: (await this.volumes()).filter(
          (b) => !v.volume || b.volume === v.volume,
        ),
        entries,
        revisions,
        sources,
        relationships: await this.links(ids),
        attachments: [
          ...new Set(revisions.map((e) => e.image_id).filter(Boolean)),
        ],
      };
      const markdown = entries
        .map((e) =>
          [
            `## Volume ${e.volume} · Page ${e.page} · ${e.kind} · ${e.created_at.slice(0, 10)}`,
            e.body,
            e.source
              ? "Source: " +
                [
                  e.source.creator,
                  e.source.title,
                  e.source.locator,
                  e.source.url,
                  e.source.context,
                ]
                  .filter(Boolean)
                  .join(", ")
              : "",
            e.topics.length ? e.topics.map((t) => "#" + t).join(" ") : "",
            e.image_id ? `![Image](images/${e.image_id})` : "",
            `<!-- ${e.entry_id} revision ${e.revision} -->`,
          ]
            .filter(Boolean)
            .join("\n\n"),
        )
        .join("\n\n");
      if (bytes(manifest) + bytes(markdown) > 1500000) {
        if (v.limit > 1)
          return this.query(tool, { ...v, limit: Math.floor(v.limit / 2) });
        fail(
          "export_too_large",
          "Revision history exceeds the export limit for one page. Read its revisions individually.",
        );
      }
      return {
        manifest,
        markdown,
        next_offset:
          rows.length > entries.length ? v.offset + entries.length : null,
      };
    }
    return fail("invalid_tool", "Unknown read.");
  }
}
