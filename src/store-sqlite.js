import { schema } from './schema.js';

const SQL = { text: 'TEXT', int: 'INTEGER', real: 'REAL', json: 'TEXT' };

/**
 * The database, on any SQLite.
 * @param run          (sql, ...values) => rows
 * @param transaction  (fn) => fn's result, all or nothing
 */
export function sqliteStore({ run, transaction }) {
  for (const [t, def] of Object.entries(schema)) {
    run(`CREATE TABLE IF NOT EXISTS ${t} (id INTEGER PRIMARY KEY AUTOINCREMENT, ${Object.entries(def.cols).map(([c, k]) => `${c} ${SQL[k]}`).join(', ')})`);
    const have = new Set(run(`PRAGMA table_info(${t})`).map((r) => r.name));
    for (const [c, k] of Object.entries(def.cols)) if (!have.has(c)) run(`ALTER TABLE ${t} ADD COLUMN ${c} ${SQL[k]}`);
    for (const u of def.unique ?? []) run(`CREATE UNIQUE INDEX IF NOT EXISTS u_${t}_${u.join('_')} ON ${t} (${u.join(', ')})`);
    for (const u of def.index ?? []) run(`CREATE INDEX IF NOT EXISTS i_${t}_${u.join('_')} ON ${t} (${u.join(', ')})`);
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
      return run(`SELECT * FROM ${t}${w} ORDER BY id`, ...args).map((r) => dec(t, r));
    },
    get(t, where) {
      const [w, args] = cond(t, where);
      return dec(t, run(`SELECT * FROM ${t}${w} LIMIT 1`, ...args)[0]);
    },
    insert(t, row) {
      const k = Object.keys(row);
      return run(`INSERT INTO ${t} (${k.map((c) => col(t, c)).join(', ')}) VALUES (${k.map(() => '?').join(', ')}) RETURNING id`, ...k.map((c) => enc(t, c, row[c])))[0].id;
    },
    update(t, id, patch) {
      const k = Object.keys(patch);
      run(`UPDATE ${t} SET ${k.map((c) => `${col(t, c)} = ?`).join(', ')} WHERE id = ?`, ...k.map((c) => enc(t, c, patch[c])), id);
    },
    remove(t, where) {
      const [w, args] = cond(t, where);
      if (!w) throw new Error('Refusing to empty a table');
      run(`DELETE FROM ${t}${w}`, ...args);
    },
    transaction,
  };
}
