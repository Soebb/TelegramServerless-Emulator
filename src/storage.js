import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';

export function storage(filename = ':memory:', clock = () => Date.now()) {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys=OFF; CREATE TABLE IF NOT EXISTS _emu_kv (space TEXT, key TEXT, value TEXT NOT NULL, expires INTEGER, PRIMARY KEY(space,key)); CREATE TABLE IF NOT EXISTS _emu_tasks (id INTEGER PRIMARY KEY, name TEXT, input TEXT, enqueued INTEGER, due INTEGER, status TEXT DEFAULT \'pending\', error TEXT)');
  const error = (type, message) => Object.assign(new Error(message), { type });
  function store(space) {
    function key(k) {
      if (typeof k !== 'string' || !/^[A-Za-z0-9_.:/-]{1,128}$/.test(k)) throw error('INVALID_REQUEST', 'Invalid key');
      return k;
    }
    function read(k) {
      const row = db.prepare('SELECT value,expires FROM _emu_kv WHERE space=? AND key=?').get(space,key(k));
      if (!row) return null;
      if (row.expires !== null && row.expires <= clock()) { db.prepare('DELETE FROM _emu_kv WHERE space=? AND key=?').run(space,k); return null; }
      return JSON.parse(row.value);
    }
    function write(k, v, { ttl } = {}) {
      key(k);
      if (ttl !== undefined && (!Number.isInteger(ttl) || ttl < 1 || ttl > 2592000)) throw error('LIMIT_EXCEEDED','Invalid ttl');
      const valid = x => x !== null && typeof x === 'object' ? (Array.isArray(x) || Object.getPrototypeOf(x)?.constructor?.name === 'Object') && Object.values(x).every(valid) : x === null || typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x));
      if (v == null || !valid(v)) throw error('INVALID_REQUEST','Invalid JSON value');
      const s = JSON.stringify(v);
      if (Buffer.byteLength(s) > 65536) throw error('LIMIT_EXCEEDED','Value too large');
      db.prepare('INSERT OR REPLACE INTO _emu_kv VALUES (?,?,?,?)').run(space,k,s,ttl === undefined ? (space === 'cache' ? clock()+2592000000 : null) : clock()+ttl*1000);
    }
    const result = {
      async get(k) { return read(k); },
      async getMany(keys) { if (!Array.isArray(keys) || keys.length > 100) throw error('LIMIT_EXCEEDED','Too many keys'); return keys.map(read); },
      async set(k,v,opts) { write(k,v,opts); },
      async add(k,v,opts) { if (read(k) !== null) return false; write(k,v,opts); return true; },
      async replace(k,v,opts) { if (read(k) === null) return false; write(k,v,opts); return true; },
      async delete(k) { if (read(k) === null) return false; db.prepare('DELETE FROM _emu_kv WHERE space=? AND key=?').run(space,k); return true; },
      async compareAndSwap(k,expected,v,opts) { const current = read(k); if (!isDeepStrictEqual(current, JSON.parse(JSON.stringify(expected ?? null)))) return {ok:false,value:current}; write(k,v,opts); return {ok:true,value:v}; },
      async incr(k,delta=1,opts={}) {
        const old = read(k);
        if (old === null && opts.create === false) return null;
        if ((old !== null && !Number.isSafeInteger(old)) || !Number.isSafeInteger(delta) || !Number.isSafeInteger((old ?? 0)+delta)) throw error('NOT_A_NUMBER','Expected safe integer');
        const n=(old ?? 0)+delta; write(k,n,old === null ? opts : {}); return n;
      },
      async decr(k,delta=1) { return result.incr(k,-delta,{create:false}); }
    };
    return result;
  }
  return { db, kv: store('kv'), cache: store('cache'), close: () => db.close() };
}
