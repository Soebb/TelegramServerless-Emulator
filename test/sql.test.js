import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storage } from '../src/storage.js';
import { rawDb, sql } from '../src/sql.js';
test('raw SQL and bound template parameters',async()=>{
  const s=storage(); const db=rawDb(s.db);
  try {
    await db.run('CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT)');
    await db.run(sql`INSERT INTO items(name) VALUES(${"hello"})`);
    const row=await db.get(sql`SELECT name FROM items WHERE name=${"hello"}`);
    assert.equal(row.name,'hello');
    assert.equal((await db.values('SELECT name FROM items'))[0][0],'hello');
  } finally { s.close(); }
});
