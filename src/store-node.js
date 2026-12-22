import { DatabaseSync } from 'node:sqlite';
import { sqliteStore } from './store-sqlite.js';

/** The database in one file, for running on an ordinary server and in tests. */
export function fileStore(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  const store = sqliteStore({
    run: (sql, ...values) => db.prepare(sql).all(...values),
    transaction(fn) {
      db.exec('BEGIN IMMEDIATE');
      try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  });
  return { ...store, close: () => db.close() };
}
