import { rawDb } from './sql.js';
const q = s => '"' + String(s).replaceAll('"','""') + '"';
const expr = (text, params=[]) => ({text,params});
const isExpr = v => v && typeof v.text === 'string' && Array.isArray(v.params);
const enc = (v,c) => {
  if(v == null) return null;
  if(c?.mode==='json') { const json=JSON.stringify(v); return c.type==='BLOB'?new TextEncoder().encode(json):json; }
  if(c?.mode==='boolean' || typeof v==='boolean') return Number(v);
  if(v instanceof Date || Object.prototype.toString.call(v)==='[object Date]') return c?.mode==='timestamp' ? Math.floor(v.getTime()/1000) : v.getTime();
  return v;
};
const dec = (v,c) => {
  if(v==null) return v;
  if(c?.mode==='json') return JSON.parse(typeof v==='string'?v:new TextDecoder().decode(v));
  if(c?.mode==='boolean') return !!v;
  if(c?.mode==='timestamp') return new Date(v*1000);
  if(c?.mode==='timestamp_ms') return new Date(v);
  if(c?.type==='BLOB' || c?.mode==='bytes') return new Uint8Array(v);
  return v;
};
const as = (v,c) => isExpr(v) ? v : expr('?', [enc(v,c)]);
const join = (xs,sep=', ') => expr(xs.map(x=>x.text).join(sep),xs.flatMap(x=>x.params));
const wrap = (a,b,c) => expr(a+b.text+c,b.params);
export function sql(strings,...values) {
  let text=strings[0], params=[];
  values.forEach((v,i)=>{const x=as(v);text+=x.text+strings[i+1];params.push(...x.params);});
  return expr(text,params);
}
sql.raw = s => expr(String(s));
function column(type, name, opts={}) {
  if(name && typeof name==='object'){opts=name;name=undefined;}
  const c={type,name,mode:opts.mode, nullable:true};
  const b={_col:c, primaryKey(o={}){c.pk=true;c.auto=!!o.autoIncrement;return b;},notNull(){c.nullable=false;return b;},unique(){c.unique=true;return b;},default(v){c.default=v;c.hasDefault=true;return b;},generatedAlwaysAs(v,o={}){c.generated=v;c.generatedMode=o.mode||'virtual';return b;},deprecated(reason){c.deprecated=reason;return b;},references(){throw Error('Foreign keys are not supported');}};
  return b;
}
export const integer=(n,o)=>column('INTEGER',n,o), text=(n,o)=>column('TEXT',n,o), real=(n,o)=>column('REAL',n,o), numeric=(n,o)=>column('NUMERIC',n,o), blob=(n,o)=>column('BLOB',n,o);
export const float=real;
export const boolean=n=>integer(n,{mode:'boolean'}), json=n=>text(n,{mode:'json'});
export function table(name, defs, extras) {
  const t={_name:name,_cols:{}};
  for(const [key,b] of Object.entries(defs)){
    const c={...b._col,key,table:name}; c.name??=key;
    c.text=q(name)+'.'+q(c.name);c.params=[];
    t[key]=c;t._cols[key]=c;
  }
  t._extras=extras?.(t)??{};
  t.strict=()=>{t._strict=true;return t;};
  t.withoutRowid=()=>{t._without=true;return t;};
  t.deprecated=r=>{t._deprecated=r;return t;};
  return t;
}
const indexBuilder=(kind,name)=>({on(...cols){return {kind,name,cols,where(w){this.predicate=w;return this;}};}});
export const index=n=>indexBuilder('index',n), uniqueIndex=n=>indexBuilder('unique',n), unique=uniqueIndex;
export const check=(name,condition)=>({kind:'check',name,condition});
export function foreignKey(){throw Error('Foreign keys are not supported');}
const bin=(op)=>(a,b)=>{const x=as(a),y=as(b,a);return expr('('+x.text+' '+op+' '+y.text+')',[...x.params,...y.params]);};
export const eq=bin('='), ne=bin('<>'), gt=bin('>'), gte=bin('>='), lt=bin('<'), lte=bin('<='), like=bin('LIKE'), notLike=bin('NOT LIKE');
export const isNull=a=>wrap('(',as(a),' IS NULL)'), isNotNull=a=>wrap('(',as(a),' IS NOT NULL)');
export const and=(...xs)=>wrap('(',join(xs.filter(Boolean).map(x=>as(x)),' AND '),')'), or=(...xs)=>wrap('(',join(xs.filter(Boolean).map(x=>as(x)),' OR '),')'), not=a=>wrap('NOT (',as(a),')');
export const between=(a,b,c)=>{let x=as(a),y=as(b,a),z=as(c,a);return expr('('+x.text+' BETWEEN '+y.text+' AND '+z.text+')',[...x.params,...y.params,...z.params]);};
export const notBetween=(a,b,c)=>not(between(a,b,c));
export const inArray=(a,vs)=>{if(!vs.length)return sql.raw('0');const x=as(a),y=join(vs.map(v=>as(v,a)));return expr('('+x.text+' IN ('+y.text+'))',[...x.params,...y.params]);};
export const notInArray=(a,v)=>not(inArray(a,v));
export const asc=a=>wrap('',as(a),' ASC'), desc=a=>wrap('',as(a),' DESC');
const agg=n=>(a)=>a===undefined?sql.raw(n+'(*)'):wrap(n+'(',as(a),')');
export const count=agg('count'),sum=agg('sum'),avg=agg('avg'),min=agg('min'),max=agg('max');
function literal(v,c){if(isExpr(v)){if(v.params.length)throw Error('SQL defaults cannot contain bound parameters');return v.text;}if(v===null)return 'NULL';if(typeof v==='number'||typeof v==='boolean')return String(enc(v,c));return "'"+String(enc(v,c)).replaceAll("'","''")+"'";}
export function migrate(db,t) {
  const cols=Object.values(t._cols).filter(c=>!c.deprecated);
  const defs=cols.map(c=>q(c.name)+' '+c.type+(c.pk?' PRIMARY KEY':'')+(c.auto?' AUTOINCREMENT':'')+(!c.nullable?' NOT NULL':'')+(c.unique?' UNIQUE':'')+(c.hasDefault?' DEFAULT '+literal(c.default,c):'')+(c.generated?' GENERATED ALWAYS AS ('+c.generated.text+') '+c.generatedMode:''));
  for(const e of Object.values(t._extras)) if(e.kind==='check')defs.push('CONSTRAINT '+q(e.name)+' CHECK ('+e.condition.text+')');
  db.exec('CREATE TABLE IF NOT EXISTS '+q(t._name)+' ('+defs.join(', ')+')'+(t._without?' WITHOUT ROWID':'')+(t._strict?(t._without?', STRICT':' STRICT'):''));
  for(const e of Object.values(t._extras)) if(e.kind==='index'||e.kind==='unique')db.exec('CREATE '+(e.kind==='unique'?'UNIQUE ':'')+'INDEX IF NOT EXISTS '+q(e.name)+' ON '+q(t._name)+' ('+e.cols.map(c=>isExpr(c)&&!c.name?c.text:q(c.name)).join(', ')+')'+(e.predicate?' WHERE '+e.predicate.text:''));
}
export function queryDb(db) {
  const raw=rawDb(db);
  function select(projection){
    let t,where,order=[],limit,offset,group=[],having,distinct=false;
    const b={from(v){t=v;return b;},where(...v){where=v.length===1?v[0]:and(...v);return b;},orderBy(...v){order=v;return b;},limit(v){limit=v;return b;},offset(v){offset=v;return b;},groupBy(...v){group=v;return b;},having(v){having=v;return b;},distinct(){distinct=true;return b;},async all(){return execute('all');},async get(){return execute('get');},async values(){return execute('values');}};
    async function execute(mode){
      if(!t)throw Error('Missing table');
      const fields=projection??t._cols, entries=Object.entries(fields);
      const parts=entries.map(([k,v])=>wrap('',as(v),' AS '+q(k)));
      let query=join(parts), text='SELECT '+(distinct?'DISTINCT ':'')+query.text+' FROM '+q(t._name), params=[...query.params];
      const add=(prefix,x)=>{text+=prefix+x.text;params.push(...x.params);};
      if(where)add(' WHERE ',as(where));if(group.length)add(' GROUP BY ',join(group.map(x=>as(x))));if(having)add(' HAVING ',as(having));if(order.length)add(' ORDER BY ',join(order.map(x=>as(x))));
      if(limit!==undefined)add(' LIMIT ',as(limit));else if(offset!==undefined)text+=' LIMIT -1';if(offset!==undefined)add(' OFFSET ',as(offset));
      if(mode==='values')return raw.values(expr(text,params));
      const rows=await raw.all(expr(text,params));
      const map=r=>Object.fromEntries(entries.map(([k,c])=>[k,dec(r[k],c)]));
      return mode==='get'?(rows.length?map(rows[0]):null):rows.map(map);
    }return b;
  }
  function write(kind,t){
    let data,where,conflict,ret=false;
    const b={values(v){data=v;return b;},set(v){data=v;return b;},where(...v){where=v.length===1?v[0]:and(...v);return b;},returning(){ret=true;return b;},onConflictDoUpdate(v){conflict=v;return b;},async run(){
      let s='',p=[];const add=x=>{s+=x.text;p.push(...x.params);};
      const cols=t._cols;
      const val=(v,c)=>isExpr(v)?v:as(v,c);
      const assignments=obj=>join(Object.entries(obj).map(([k,v])=>{if(!cols[k])throw Error('Unknown column '+k);return wrap(q(cols[k].name)+' = ',val(v,cols[k]),'');}));
      if(kind==='insert'){
        const rows=Array.isArray(data)?data:[data];if(!rows.length)throw Error('Empty insert');
        const keys=Object.keys(cols).filter(k=>rows.some(r=>r[k]!==undefined));
        if(!keys.length){if(rows.length!==1)throw Error('Empty batch');s='INSERT INTO '+q(t._name)+' DEFAULT VALUES';}
        else {s='INSERT INTO '+q(t._name)+' ('+keys.map(k=>q(cols[k].name)).join(', ')+') VALUES ';add(join(rows.map(r=>wrap('(',join(keys.map(k=>r[k]===undefined?(cols[k].hasDefault?expr(literal(cols[k].default,cols[k])):expr('NULL')):val(r[k],cols[k]))),')'))));}
        if(conflict){const targets=Array.isArray(conflict.target)?conflict.target:[conflict.target];s+=' ON CONFLICT ('+targets.map(c=>q(c.name)).join(', ')+') DO UPDATE SET ';add(assignments(conflict.set));}
      } else if(kind==='update'){s='UPDATE '+q(t._name)+' SET ';add(assignments(data));}
      else s='DELETE FROM '+q(t._name);
      if(where){s+=' WHERE ';add(as(where));}
      if(ret)s+=' RETURNING *';
      const stmt=db.prepare(s);
      if(ret){const rows=stmt.all(...p).map(r=>Object.fromEntries(Object.entries(cols).map(([k,c])=>[k,dec(r[c.name],c)])));return rows;}
      const r=stmt.run(...p);return {rowsAffected:Number(r.changes),lastInsertRowid:Number(r.lastInsertRowid),rows:[]};
    }};return b;
  }
  return {...raw,select,insert:t=>write('insert',t),update:t=>write('update',t),delete:t=>write('delete',t),async $count(t,w){const b=select({n:count()}).from(t);if(w)b.where(w);return (await b.get()).n;}};
}
