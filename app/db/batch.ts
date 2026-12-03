import type { Db } from "./client";

/** Runs statements atomically on D1 (batch); one by one on the SQLite used in tests. */
export async function runAll(db: Db, statements: { run: () => unknown }[]): Promise<void> {
  if (statements.length === 0) return;
  const batch = (db as { batch?: (s: unknown[]) => Promise<unknown> }).batch;
  if (batch) await batch.call(db, statements);
  else for (const statement of statements) await statement.run();
}
