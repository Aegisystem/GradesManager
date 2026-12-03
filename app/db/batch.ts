import type { Db } from "./client";

/**
 * Runs statements atomically on D1 (batch); one by one on the SQLite used in tests.
 * Returns how many rows each statement changed, in order.
 */
export async function runAll(db: Db, statements: { run: () => unknown }[]): Promise<number[]> {
  if (statements.length === 0) return [];
  const batch = (db as { batch?: (s: unknown[]) => Promise<unknown[]> }).batch;
  const results = batch ? await batch.call(db, statements) : [];
  if (!batch) for (const statement of statements) results.push(await statement.run());
  return results.map(changesOf);
}

// D1 reports { meta: { changes } }; better-sqlite3 reports { changes }.
function changesOf(result: unknown): number {
  const r = result as { meta?: { changes?: number }; changes?: number } | null;
  return r?.meta?.changes ?? r?.changes ?? 0;
}
