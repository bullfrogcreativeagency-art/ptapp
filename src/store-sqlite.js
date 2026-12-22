import { DatabaseSync } from 'node:sqlite';
import { schema } from './schema.js';

const SQL = { text: 'TEXT', int: 'INTEGER', real: 'REAL', json: 'TEXT' };

export function sqliteStore(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  for (const [t, def] of Object.entries(schema)) {
    db.exec(`CREATE TABLE IF NOT EXISTS ${t} (id INTEGER PRIMARY KEY AUTOINCREMENT, ${Object.entries(def.cols).map(([c, k]) => `${c} ${SQL[k]}`).join(', ')})`);
    const have = new Set(db.prepare(`PRAGMA table_info(${t})`).all().map((r) => r.name));
    for (const [c, k] of Object.entries(def.cols)) if (!have.has(c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${SQL[k]}`);
    for (const u of def.unique ?? []) db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS u_${t}_${u.join('_')} ON ${t} (${u.join(', ')})`);
    for (const u of def.index ?? []) db.exec(`CREATE INDEX IF NOT EXISTS i_${t}_${u.join('_')} ON ${t} (${u.join(', ')})`);
  }

  // Column names come from code, never from a request, and are checked against the schema anyway.
  const col = (t, c) => {
    if (c !== 'id' && !Object.hasOwn(schema[t].cols, c)) throw new Error(`Unknown column ${t}.${c}`);
    return c;
  };
  const enc = (t, c, v) => (v == null ? null : schema[t].cols[c] === 'json' ? JSON.stringify(v) : v);
  const dec = (t, row) => {
    if (!row) return null;
    for (const [c, k] of Object.entries(schema[t].cols)) if (k === 'json') row[c] = JSON.parse(row[c] ?? '[]');
    return { ...row };
  };
  const cond = (t, where) => {
    const keys = Object.keys(where);
    return [keys.length ? ' WHERE ' + keys.map((k) => `${col(t, k)} = ?`).join(' AND ') : '', keys.map((k) => where[k])];
  };

  return {
    find(t, where = {}) {
      const [w, args] = cond(t, where);
      return db.prepare(`SELECT * FROM ${t}${w} ORDER BY id`).all(...args).map((r) => dec(t, r));
    },
    get(t, where) {
      const [w, args] = cond(t, where);
      return dec(t, db.prepare(`SELECT * FROM ${t}${w} LIMIT 1`).get(...args));
    },
    insert(t, row) {
      const k = Object.keys(row);
      const r = db.prepare(`INSERT INTO ${t} (${k.map((c) => col(t, c)).join(', ')}) VALUES (${k.map(() => '?').join(', ')})`).run(...k.map((c) => enc(t, c, row[c])));
      return Number(r.lastInsertRowid);
    },
    update(t, id, patch) {
      const k = Object.keys(patch);
      db.prepare(`UPDATE ${t} SET ${k.map((c) => `${col(t, c)} = ?`).join(', ')} WHERE id = ?`).run(...k.map((c) => enc(t, c, patch[c])), id);
    },
    remove(t, where) {
      const [w, args] = cond(t, where);
      if (!w) throw new Error('Refusing to empty a table');
      db.prepare(`DELETE FROM ${t}${w}`).run(...args);
    },
    transaction(fn) {
      db.exec('BEGIN IMMEDIATE');
      try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    close: () => db.close(),
  };
}
