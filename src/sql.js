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
    if (Array.isArray(params)) return params;
    return [params];
  }
  return {
    async all(q,p) { return prepare(q,p).all(...args(q,p)); },
    async get(q,p) { return prepare(q,p).get(...args(q,p)) ?? null; },
    async values(q,p) { const stmt=prepare(q,p); stmt.setReturnArrays(true); return stmt.all(...args(q,p)); },
    async run(q,p) { const r=prepare(q,p).run(...args(q,p)); return {rowsAffected:Number(r.changes),lastInsertRowid:Number(r.lastInsertRowid),rows:[]}; }
  };
}
