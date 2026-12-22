// Same interface as the SQLite store, held in memory. Used by the clickable demo.
export function memoryStore(data = {}) {
  const rows = (t) => (data[t] ??= []);
  const match = (where) => (r) => Object.keys(where).every((k) => r[k] === where[k]);
  const copy = (r) => (r ? structuredClone(r) : null);
  return {
    data,
    find: (t, where = {}) => rows(t).filter(match(where)).map(copy),
    get: (t, where) => copy(rows(t).find(match(where))),
    insert(t, row) {
      const id = rows(t).reduce((m, r) => Math.max(m, r.id), 0) + 1;
      rows(t).push({ ...structuredClone(row), id });
      return id;
    },
    update(t, id, patch) { Object.assign(rows(t).find((r) => r.id === id) ?? {}, structuredClone(patch)); },
    remove(t, where) { data[t] = rows(t).filter((r) => !match(where)(r)); },
    transaction: (fn) => fn(),
  };
}
