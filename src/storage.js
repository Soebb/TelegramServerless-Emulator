import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';

export class KvError extends Error { constructor(type, message, parameters={}) { super(message); this.type=type; this.parameters=parameters; } }
export class CacheError extends KvError {}
export function storage(filename = ':memory:', clock = () => Date.now()) {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys=OFF; CREATE TABLE IF NOT EXISTS _emu_kv (space TEXT, key TEXT, value TEXT NOT NULL, expires INTEGER, PRIMARY KEY(space,key)); CREATE TABLE IF NOT EXISTS _emu_tasks (id INTEGER PRIMARY KEY, name TEXT, input TEXT, enqueued INTEGER, due INTEGER, status TEXT DEFAULT \'pending\', error TEXT)');
  function store(space) {
    const error = (type, message) => new (space === 'kv' ? KvError : CacheError)(type, message);
    function key(k) {
      if (typeof k !== 'string' || !/^[A-Za-z0-9_.:/-]{1,128}$/.test(k)) throw error('INVALID_REQUEST', 'Invalid key');
      return k;
    }
    function read(k, opts={}) {
      const row = db.prepare('SELECT value,expires FROM _emu_kv WHERE space=? AND key=?').get(space,key(k));
      if (!row) return null;
      if (row.expires !== null && row.expires <= clock()) { db.prepare('DELETE FROM _emu_kv WHERE space=? AND key=?').run(space,k); return null; }
      return decode(row.value, opts);
    }
    function decode(s, opts={}) {
      if (s.startsWith('bigint:')) { const n=BigInt(s.slice(7)); return opts.bigint ? n : Number(n); }
      const v=JSON.parse(s); return opts.bigint && Number.isInteger(v) ? BigInt(v) : v;
    }
    function write(k, v, { ttl } = {}) {
      key(k);
      if (ttl !== undefined && (!Number.isInteger(ttl) || ttl < 1 || ttl > 2592000)) throw error('LIMIT_EXCEEDED','Invalid ttl');
      const valid = x => x !== null && typeof x === 'object' ? (Array.isArray(x) || Object.getPrototypeOf(x)?.constructor?.name === 'Object') && Object.values(x).every(valid) : x === null || typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x));
      if (v == null || (typeof v !== 'bigint' && !valid(v))) throw error('INVALID_REQUEST','Invalid JSON value');
      const s = typeof v === 'bigint' ? 'bigint:'+v.toString() : JSON.stringify(v);
      if (Buffer.byteLength(s) > 65536) throw error('LIMIT_EXCEEDED','Value too large');
      db.prepare('INSERT OR REPLACE INTO _emu_kv VALUES (?,?,?,?)').run(space,k,s,ttl === undefined ? (space === 'cache' ? clock()+2592000000 : null) : clock()+ttl*1000);
    }
    const result = {
      async get(k, opts) { return read(k,opts); },
      async getMany(keys, opts) { if (!Array.isArray(keys) || keys.length > 100) throw error('LIMIT_EXCEEDED','Too many keys'); return keys.map(k=>read(k,opts)); },
      async set(k,v,opts) { write(k,v,opts); },
      async add(k,v,opts) { if (read(k) !== null) return false; write(k,v,opts); return true; },
      async replace(k,v,opts) { if (read(k) === null) return false; write(k,v,opts); return true; },
      async delete(k) { if (read(k) === null) return false; db.prepare('DELETE FROM _emu_kv WHERE space=? AND key=?').run(space,k); return true; },
      async compareAndSwap(k,expected,v,opts={}) {
        const current=read(k,{bigint:opts.bigint});
        const equal=isDeepStrictEqual(current,expected ?? null) ||
          (typeof current==='bigint' && Number.isSafeInteger(expected) && current===BigInt(expected));
        if (!equal) return {ok:false,value:current};
        write(k,v,opts); return {ok:true,value:read(k,opts)};
      },
      async incr(k,delta=1,opts={}) {
        const old=read(k,{bigint:true});
        if (old===null && opts.create===false) return null;
        if ((old!==null && typeof old!=='bigint') || (typeof delta!=='bigint' && !Number.isSafeInteger(delta))) throw error('NOT_A_NUMBER','Expected integer');
        const n=(old ?? 0n)+BigInt(delta);
        if (n < -(1n<<63n) || n > (1n<<63n)-1n) throw error('LIMIT_EXCEEDED','Counter outside signed 64-bit range');
        write(k,n,old===null ? opts : {});
        return opts.bigint ? n : Number(n);
      },
      async decr(k,delta=1,opts={}) { return result.incr(k,-delta,{...opts,create:false}); }
    };
    if (space==='kv') {
      function page(opts={}, entries=false) {
        const {prefix='',cursor=null,limit=100}=opts;
        if (typeof prefix!=='string' || (prefix && !/^[A-Za-z0-9_.:/-]{1,128}$/.test(prefix))) throw error('INVALID_REQUEST','Invalid prefix');
        if (!Number.isInteger(limit) || limit<1 || limit>(entries?100:1000)) throw error('LIMIT_EXCEEDED','Invalid page limit');
        if (cursor!==null && (typeof cursor!=='string' || !cursor.startsWith('v1:'))) throw error('INVALID_REQUEST','Invalid cursor');
        const after=cursor===null ? '' : cursor.slice(3);
        const rows=db.prepare('SELECT key,value FROM _emu_kv WHERE space=? AND (expires IS NULL OR expires>?) AND substr(key,1,?)=? AND key>? ORDER BY key COLLATE BINARY LIMIT ?').all(space,clock(),prefix.length,prefix,after,limit+1);
        const more=rows.length>limit; if(more) rows.pop();
        const next=more ? 'v1:'+rows.at(-1).key : null;
        return entries ? {entries:rows.map(r=>[r.key,decode(r.value,opts)]),cursor:next} : {keys:rows.map(r=>r.key),cursor:next};
      }
      result.list=async opts=>page(opts);
      result.entries=async opts=>page(opts,true);
    }
    return result;
  }
  return { db, kv: store('kv'), cache: store('cache'), close: () => db.close() };
}
