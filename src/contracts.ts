import { z } from "zod";

export const id = z.string().uuid();
const key = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_.:-]+$/)
  .describe(
    "Unique operation ID, e.g. a UUID. Reuse only to retry exactly the same arguments.",
  );
const body = z
  .string()
  .max(16000)
  .regex(/\S/)
  .describe(
    "Original text or Markdown. Use a leading # heading for an optional title.",
  );
const text = z.string().trim().min(1).max(300);
const volume = z.number().int().positive();
export const kind = z.enum([
  "quotation",
  "observation",
  "reflection",
  "question",
  "synthesis",
]);
export const authorship = z.enum(["user", "external", "agent"]);
export const source = z.strictObject({
  type: z.enum([
    "book",
    "article",
    "video",
    "film",
    "social",
    "conversation",
    "experience",
    "other",
  ]),
  title: text.optional(),
  creator: text.optional(),
  locator: text.optional(),
  url: z
    .string()
    .url()
    .max(2048)
    .regex(/^https?:\/\//i)
    .optional(),
  context: z.string().max(2000).optional(),
  attribution: z
    .enum(["user_supplied", "agent_inferred", "unknown"])
    .default("unknown"),
});
const topics = z.array(text).max(12);
const item = z
  .strictObject({
    kind,
    body,
    authorship,
    source: source.optional(),
    topics: topics.default([]),
    image_id: id.optional(),
  })
  .refine(
    (v) => v.kind !== "quotation" || v.authorship !== "agent",
    "An agent-generated passage is not a quotation.",
  );
const selection = z.strictObject({
  entry_id: id,
  revision: z.number().int().positive(),
});
const change = {
  key,
  entry_id: id,
  expected_revision: z.number().int().positive(),
};
const capacity = z.number().int().min(2).max(384).multipleOf(2);
const paper = z.enum(["plain", "dotted", "ruled", "grid"]);
const cover = z.enum(["forest", "ink", "clay", "ocean", "plum", "ochre"]);
const title = text.max(70);
const pagination = {
  limit: z.number().int().min(1).max(30).default(10),
  offset: z.number().int().min(0).default(0),
};
export const contracts = {
  save: z.strictObject({ key, entry: item, volume: volume.optional() }),
  capture: z.strictObject({ key, entries: z.array(item).min(1).max(20) }),
  commit: z.strictObject({
    key,
    capture_id: id,
    entries: z.array(selection).min(1).max(20),
    volume: volume.optional(),
  }),
  discard: z.strictObject({ key, capture_id: id, entry_id: id.optional() }),
  search: z.strictObject({
    query: z.string().max(512).default(""),
    kind: kind.optional(),
    topic: text.optional(),
    volume: volume.optional(),
    status: z.enum(["saved", "draft", "trashed"]).default("saved"),
    bookmarked: z.boolean().optional(),
    order: z
      .enum(["relevance", "oldest", "newest", "page"])
      .default("relevance"),
    ...pagination,
  }),
  read: z.strictObject({
    entry_id: id,
    revision: z.number().int().positive().optional(),
    include_history: z.boolean().default(false),
  }),
  revise: z.strictObject({
    ...change,
    body,
    authorship,
    source: source.nullable().optional(),
    topics: topics.optional(),
    image_id: id.nullable().optional(),
  }),
  link: z.strictObject({
    key,
    from_entry: id,
    to_entry: id,
    kind: z.enum([
      "develops",
      "contradicts",
      "responds_to",
      "supports",
      "related",
    ]),
    note: z.string().max(2000).optional(),
  }),
  unlink: z.strictObject({ key, relationship_id: id }),
  revisit: z.strictObject({
    limit: z.number().int().min(1).max(20).default(5),
    volume: volume.optional(),
  }),
  trash: z.strictObject(change),
  restore: z.strictObject(change),
  bookmark: z.strictObject({ key, entry_id: id, bookmarked: z.boolean() }),
  shelf: z.strictObject({}),
  create_volume: z.strictObject({
    key,
    title,
    capacity: capacity.default(96),
    paper: paper.default("dotted"),
    cover: cover.default("forest"),
  }),
  edit_volume: z.strictObject({
    key,
    volume,
    title: title.optional(),
    paper: paper.optional(),
    cover: cover.optional(),
    capacity: capacity.optional(),
    set_active: z.literal(true).optional(),
  }),
  contents: z.strictObject({ volume }),
  export_book: z.strictObject({
    volume: volume.optional(),
    offset: z.number().int().min(0).default(0),
    limit: z.number().int().min(1).max(50).default(30),
    book_revision: z.number().int().min(0).optional(),
  }),
};
export type ToolName = keyof typeof contracts;
export type Input<T extends ToolName> = z.infer<(typeof contracts)[T]>;
export const scopes = [
  "book:read",
  "book:draft",
  "book:write",
  "book:export",
  "book:trash",
  "offline_access",
] as const;
export type Scope = (typeof scopes)[number];
export const toolScopes: Record<ToolName, Scope> = {
  save: "book:write",
  capture: "book:draft",
  discard: "book:draft",
  commit: "book:write",
  search: "book:read",
  read: "book:read",
  revise: "book:write",
  link: "book:write",
  unlink: "book:write",
  revisit: "book:read",
  trash: "book:trash",
  restore: "book:trash",
  bookmark: "book:write",
  shelf: "book:read",
  create_volume: "book:write",
  edit_volume: "book:write",
  contents: "book:read",
  export_book: "book:export",
};
