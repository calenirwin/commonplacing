CREATE TABLE shelves (
  owner TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 0 CONSTRAINT serialized CHECK (version >= 0),
  active INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE volumes (
  owner TEXT NOT NULL, volume INTEGER NOT NULL, title TEXT NOT NULL,
  cover TEXT NOT NULL, paper TEXT NOT NULL, capacity INTEGER NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY(owner, volume)
);
--> statement-breakpoint
CREATE TABLE entries (
  owner TEXT NOT NULL, id TEXT NOT NULL, capture_id TEXT NOT NULL, kind TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('draft','saved','trashed','discarded')),
  revision INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  volume INTEGER, page INTEGER, bookmarked INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(owner, id), UNIQUE(owner, volume, page)
);
--> statement-breakpoint
CREATE INDEX entries_by_capture ON entries(owner,capture_id,status);
--> statement-breakpoint
CREATE INDEX entries_by_date ON entries(owner,status,updated_at);
--> statement-breakpoint
CREATE TABLE revisions (
  owner TEXT NOT NULL, entry_id TEXT NOT NULL, revision INTEGER NOT NULL,
  body TEXT NOT NULL, authorship TEXT NOT NULL, topics TEXT NOT NULL, source_id TEXT, source TEXT,
  image_id TEXT, revision_at TEXT NOT NULL, client_id TEXT NOT NULL,
  PRIMARY KEY(owner,entry_id,revision),
  FOREIGN KEY(owner,entry_id) REFERENCES entries(owner,id)
);
--> statement-breakpoint
CREATE TABLE relationships (
  owner TEXT NOT NULL, id TEXT NOT NULL, from_entry TEXT NOT NULL, to_entry TEXT NOT NULL,
  kind TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL,
  PRIMARY KEY(owner,id), UNIQUE(owner,from_entry,to_entry,kind)
);
--> statement-breakpoint
CREATE TABLE receipts (
  owner TEXT NOT NULL, key TEXT NOT NULL, tool TEXT NOT NULL, hash TEXT NOT NULL, result TEXT NOT NULL,
  PRIMARY KEY(owner,key)
);
--> statement-breakpoint
CREATE VIRTUAL TABLE entry_fts USING fts5(owner UNINDEXED,entry_id UNINDEXED,body,source,topics,tokenize='unicode61');
