import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storage } from '../src/storage.js';
import { queryDb, table, integer, text, blob, json, sql, migrate, eq } from '../src/query.js';
import { EndpointError } from '../src/sdk-errors.js';
import { taskQueue } from '../src/tasks.js';
import vm from 'node:vm';

test('raw SQL named parameters and RETURNING', async () => {
  const s=storage();
  try {
    const db=queryDb(s.db);
    await db.run('CREATE TABLE sample (id INTEGER PRIMARY KEY, name TEXT)');
    const r=await db.run('INSERT INTO sample(name) VALUES (:name) RETURNING id,name',{':name':'hello'});
    assert.equal(r.rowsAffected,1);
    assert.equal(r.rows[0].name,'hello');
    assert.equal((await db.get('SELECT name FROM sample WHERE id=:id',{':id':1})).name,'hello');
  } finally { s.close(); }
});

test('blob JSON round trip and typed projection', async () => {
  const s=storage();
  try {
    const t=table('items',{id:integer().primaryKey(), data:blob({mode:'json'}), title:text()});
    migrate(s.db,t);
    const db=queryDb(s.db);
    await db.insert(t).values({id:1,data:{a:2},title:'ok'}).run();
    const row=await db.select().from(t).where(eq(t.id,1)).get();
    assert.deepEqual(row.data,{a:2});
    assert.equal(row.title,'ok');
  } finally { s.close(); }
});

test('task dates from the sandbox and endpoint errors', async () => {
  const s=storage();
  try {
    const q=taskQueue(s.db,'tgcloud',()=>100000);
    const at=vm.runInNewContext('new Date(110000)');
    await q.enqueue('reminder',{}, {at});
    assert.equal(s.db.prepare('SELECT due FROM _emu_tasks').get().due,110);
    const e=new EndpointError('Not found',{code:'MISSING'});
    assert.equal(e.type,'ENDPOINT_ERROR');
    assert.equal(e.description,'Not found');
    assert.equal(e.parameters.code,'MISSING');
  } finally { s.close(); }
});
