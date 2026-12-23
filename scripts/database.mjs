import fs from "node:fs/promises";
export async function migrate(db) {
  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS local_migrations(name TEXT PRIMARY KEY)",
    )
    .run();
  for (const name of (await fs.readdir("drizzle"))
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    if (
      await db
        .prepare("SELECT 1 FROM local_migrations WHERE name=?")
        .bind(name)
        .first()
    )
      continue;
    const sql = await fs.readFile("drizzle/" + name, "utf8");
    const stmts = sql
      .split("--> statement-breakpoint")
      .map((s) => db.prepare(s.trim()));
    await db.batch([
      ...stmts,
      db.prepare("INSERT INTO local_migrations VALUES(?)").bind(name),
    ]);
  }
}
