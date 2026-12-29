import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';

export class KvError extends Error { constructor(type, message, parameters={}) { super(message); this.type=type; this.parameters=parameters; } }
export class CacheError extends KvError {}
export function storage(filename = ':memory:', clock = () => Date.now(), limits = {}) {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys=OFF; CREATE TABLE IF NOT EXISTS _emu_kv (space TEXT, key TEXT, value TEXT NOT NULL, expires INTEGER, PRIMARY KEY(space,key)); CREATE TABLE IF NOT EXISTS _emu_tasks (id INTEGER PRIMARY KEY, name TEXT, input TEXT, enqueued INTEGER, due INTEGER, status TEXT DEFAULT \'pending\', error TEXT)');
  // Optional local quotas; values are emulator policy, not Telegram limits.
  for (const [k,v] of Object.entries(limits)) {
    if (!['kvBytes','cacheBytes','kvRateCount','kvRateWindowMs','kvUnavailableRequests'].includes(k) || !Number.isSafeInteger(v) || v < 1) throw new RangeError('Invalid storage limit: '+k);
  }
  if ((limits.kvRateCount === undefined) !== (limits.kvRateWindowMs === undefined)) throw new RangeError('Set both kvRateCount and kvRateWindowMs');
  let unavailableRemaining=limits.kvUnavailableRequests ?? 0;
  function checkAvailable() {
    if (unavailableRemaining > 0) { unavailableRemaining--; throw new KvError('UNAVAILABLE','Simulated KV outage'); }
  }
  const rateTimes = [];
  function checkRate() {
    if (limits.kvRateCount === undefined) return;
    const now=clock(), window=limits.kvRateWindowMs;
    while (rateTimes.length && rateTimes[0] <= now-window) rateTimes.shift();
    if (rateTimes.length >= limits.kvRateCount) throw new KvError('RATE_LIMITED','KV rate limit exceeded',{retry_after:Math.max(1,Math.ceil((rateTimes[0]+window-now)/1000))});
    rateTimes.push(now);
  }
  db.exec('CREATE TABLE IF NOT EXISTS _emu_cache_access (key TEXT PRIMARY KEY, seq INTEGER NOT NULL)');
  const touch = k => db.prepare('INSERT OR REPLACE INTO _emu_cache_access VALUES (?,(SELECT COALESCE(MAX(seq),0)+1 FROM _emu_cache_access))').run(k);
  function store(space) {
    const error = (type, message, parameters={}) => new (space === 'kv' ? KvError : CacheError)(type, message, parameters);
    function key(k) {
      if (typeof k === 'string' && k.length > 128) throw error('LIMIT_EXCEEDED', 'Key too long', {limit:'key_length'});
      if (typeof k !== 'string' || !/^[A-Za-z0-9_.:/-]{1,128}$/.test(k)) throw error('INVALID_REQUEST', 'Invalid key');
      return k;
    }
    function read(k, opts={}) {
      const row = db.prepare('SELECT value,expires FROM _emu_kv WHERE space=? AND key=?').get(space,key(k));
      if (!row) return null;
      if (row.expires !== null && row.expires <= clock()) { db.prepare('DELETE FROM _emu_kv WHERE space=? AND key=?').run(space,k); return null; }
      if (space==='cache') touch(k);
      return decode(row.value, opts);
    }
    function decode(s, opts={}) {
      if (s.startsWith('bigint:')) { const n=BigInt(s.slice(7)); return opts.bigint ? n : Number(n); }
      const v=JSON.parse(s); return opts.bigint && Number.isInteger(v) ? BigInt(v) : v;
    }
    function write(k, v, { ttl } = {}) {
      key(k);
      if (ttl !== undefined && (!Number.isInteger(ttl) || ttl < 1 || ttl > 2592000)) throw error('LIMIT_EXCEEDED','Invalid ttl',{limit:'ttl'});
      const valid = x => x !== null && typeof x === 'object' ? (Array.isArray(x) || Object.getPrototypeOf(x)?.constructor?.name === 'Object') && Object.values(x).every(valid) : x === null || typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x));
      if (v == null || (typeof v !== 'bigint' && !valid(v))) throw error('INVALID_REQUEST','Invalid JSON value');
      const s = typeof v === 'bigint' ? 'bigint:'+v.toString() : JSON.stringify(v);
      if (Buffer.byteLength(s) > 65536) throw error('LIMIT_EXCEEDED','Value too large',{limit:'value_bytes'});
      const cap = space==='kv' ? limits.kvBytes : limits.cacheBytes;
      if (cap !== undefined) {
        const now=clock();
        db.prepare('DELETE FROM _emu_kv WHERE space=? AND expires IS NOT NULL AND expires<=?').run(space,now);
        const size = () => Number(db.prepare('SELECT COALESCE(SUM(length(CAST(key AS BLOB))+length(CAST(value AS BLOB))),0) n FROM _emu_kv WHERE space=? AND key<>?').get(space,k).n);
        const needed=Buffer.byteLength(k)+Buffer.byteLength(s);
        if (needed>cap) throw error('LIMIT_EXCEEDED','Store full',{limit:'storage'});
        if (space==='kv' && size()+needed>cap) throw error('LIMIT_EXCEEDED','Store full',{limit:'storage'});
        while (space==='cache' && size()+needed>cap) {
          const victim=db.prepare("SELECT v.key FROM _emu_kv v LEFT JOIN _emu_cache_access a ON v.key=a.key WHERE v.space='cache' AND v.key<>? ORDER BY COALESCE(a.seq,0),v.key LIMIT 1").get(k);
          if (!victim) throw error('LIMIT_EXCEEDED','Store full',{limit:'storage'});
          db.prepare("DELETE FROM _emu_kv WHERE space='cache' AND key=?").run(victim.key);
          db.prepare('DELETE FROM _emu_cache_access WHERE key=?').run(victim.key);
        }
      }
      db.prepare('INSERT OR REPLACE INTO _emu_kv VALUES (?,?,?,?)').run(space,k,s,ttl === undefined ? (space === 'cache' ? clock()+2592000000 : null) : clock()+ttl*1000);
      if (space==='cache') touch(k);
    }
    function atomic(fn) {
      db.exec('BEGIN IMMEDIATE');
      try { const value=fn(); db.exec('COMMIT'); return value; }
      catch(e) { db.exec('ROLLBACK'); throw e; }
    }
    const result = {
      async get(k, opts) { if (space==='kv' && opts?.consistent) checkRate(); return read(k,opts); },
      async getMany(keys, opts) { if (!Array.isArray(keys) || keys.length > 100) throw error('LIMIT_EXCEEDED','Too many keys',{limit:'keys'}); if (space==='kv' && opts?.consistent) checkRate(); return keys.map(k=>read(k,opts)); },
      async set(k,v,opts) { write(k,v,opts); },
      async add(k,v,opts) { return atomic(()=>{ if (read(k) !== null) return false; write(k,v,opts); return true; }); },
      async replace(k,v,opts) { return atomic(()=>{ if (read(k) === null) return false; write(k,v,opts); return true; }); },
      async delete(k) { return atomic(()=>{ if (read(k) === null) return false; db.prepare('DELETE FROM _emu_kv WHERE space=? AND key=?').run(space,k); return true; }); },
      async compareAndSwap(k,expected,v,opts={}) {
        return atomic(()=>{
        const current=read(k,{bigint:opts.bigint});
        const equal=isDeepStrictEqual(current,expected ?? null) ||
          (typeof current==='bigint' && Number.isSafeInteger(expected) && current===BigInt(expected));
        if (!equal) return {ok:false,value:current};
        write(k,v,opts); return {ok:true,value:read(k,opts)};
        });
      },
      async incr(k,delta=1,opts={}) {
        return atomic(()=>{
        const old=read(k,{bigint:true});
        if (old===null && opts.create===false) return null;
        if ((old!==null && typeof old!=='bigint') || (typeof delta!=='bigint' && !Number.isSafeInteger(delta))) throw error('NOT_A_NUMBER','Expected integer');
        const n=(old ?? 0n)+BigInt(delta);
        if (n < -(1n<<63n) || n > (1n<<63n)-1n) throw error('LIMIT_EXCEEDED','Counter outside signed 64-bit range');
        const existing=db.prepare('SELECT expires FROM _emu_kv WHERE space=? AND key=?').get(space,k);
        write(k,n,old===null ? opts : {});
        if(old!==null) db.prepare('UPDATE _emu_kv SET expires=? WHERE space=? AND key=?').run(existing.expires,space,k);
        return opts.bigint ? n : Number(n);
        });
      },
      async decr(k,delta=1,opts={}) { return result.incr(k,-delta,{...opts,create:false}); }
    };
    if (space==='kv') {
      function page(opts={}, entries=false) {
        const {prefix='',cursor=null,limit=100}=opts;
        if (typeof prefix!=='string' || (prefix && !/^[A-Za-z0-9_.:/-]{1,128}$/.test(prefix))) throw error('INVALID_REQUEST','Invalid prefix');
        if (!Number.isInteger(limit) || limit<1 || limit>(entries?100:1000)) throw error('LIMIT_EXCEEDED','Invalid page limit');
        if (cursor!==null && (typeof cursor!=='string' || !cursor.startsWith('v1:'))) throw error('INVALID_REQUEST','Invalid cursor');
        checkRate();
        const after=cursor===null ? '' : cursor.slice(3);
        const rows=db.prepare('SELECT key,value FROM _emu_kv WHERE space=? AND (expires IS NULL OR expires>?) AND substr(key,1,?)=? AND key>? ORDER BY key COLLATE BINARY LIMIT ?').all(space,clock(),prefix.length,prefix,after,limit+1);
        const more=rows.length>limit; if(more) rows.pop();
        const next=more ? 'v1:'+rows.at(-1).key : null;
        return entries ? {entries:rows.map(r=>[r.key,decode(r.value,opts)]),cursor:next} : {keys:rows.map(r=>r.key),cursor:next};
      }
      result.list=async opts=>page(opts);
      result.entries=async opts=>page(opts,true);
    }
    if (space==='kv') {
      // Fault injection applies once per public operation, not to internal atomic reads.
      for (const [name,fn] of Object.entries(result)) {
        result[name]=async (...args)=>{ checkAvailable(); return fn(...args); };
      }
    }
    return result;
  }
  return { db, kv: store('kv'), cache: store('cache'), close: () => db.close() };
}
