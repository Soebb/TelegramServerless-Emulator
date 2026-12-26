// Partial sdk/db: raw SQL and parameterized template fragments only.
const fragment = Symbol('sql');
export function sql(strings,...values) {
  let text=strings[0], params=[];
  values.forEach((v,i)=>{
    if (v && v[fragment]) { text+=v.text; params.push(...v.params); }
    else { text+='?'; params.push(typeof v==='boolean' ? Number(v) : v); }
    text+=strings[i+1];
  });
  return { [fragment]:true,text,params };
}
export function rawDb(db) {
  function prepare(query, params=[]) {
    if (query?.[fragment] || (query && typeof query.text === 'string' && Array.isArray(query.params))) return db.prepare(query.text);
    return db.prepare(query);
  }
  function args(query, params) {
    if (query?.[fragment] || (query && typeof query.text === 'string' && Array.isArray(query.params))) return query.params;
    if (params === undefined) return [];
    if (params && typeof params === 'object' && !Array.isArray(params) && !ArrayBuffer.isView(params)) return [params];
    if (Array.isArray(params)) return params;
    return [params];
  }
  return {
    async all(q,p) { return prepare(q,p).all(...args(q,p)); },
    async get(q,p) { return prepare(q,p).get(...args(q,p)) ?? null; },
    async values(q,p) { const stmt=prepare(q,p); stmt.setReturnArrays(true); return stmt.all(...args(q,p)); },
    async run(q,p) {
      const stmt=prepare(q,p), params=args(q,p);
      // SQLite's run() discards RETURNING rows; all() preserves them.
      const source=typeof q==='string'?q:q.text;
      if (/\bRETURNING\b/i.test(source)) {
        const rows=stmt.all(...params);
        const info=db.prepare('SELECT changes() AS changes, last_insert_rowid() AS id').get();
        return {rowsAffected:Number(info.changes),lastInsertRowid:Number(info.id),rows};
      }
      const r=stmt.run(...params); return {rowsAffected:Number(r.changes),lastInsertRowid:Number(r.lastInsertRowid),rows:[]};
    }
  };
}
