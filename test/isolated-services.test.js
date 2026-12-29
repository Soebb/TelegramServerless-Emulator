import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {invokeIsolated} from '../src/isolated-runtime.js';
import {storage} from '../src/storage.js';
import {queryDb} from '../src/query.js';
import {taskQueue} from '../src/tasks.js';
import {createFetch} from '../src/http.js';

test('worker bridges fetch, SQL, KV, cache and tasks',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'worker-services-'));
 const s=storage();
 try {
  await mkdir(path.join(root,'handlers')); await mkdir(path.join(root,'tasks'));
  await writeFile(path.join(root,'tasks','job.js'),'export default () => {};');
  s.db.exec('CREATE TABLE sample (id INTEGER PRIMARY KEY, value TEXT)');
  await writeFile(path.join(root,'handlers','test.js'),`
   import {db,kv,cache,tasks,fetch} from 'sdk';
   import {table,integer,text,eq} from 'sdk/db';
   const t=table('sample',{id:integer('id').primaryKey(),value:text('value')});
   export default async()=>{
    await db.insert(t).values({id:1,value:'hello'}).run();
    const row=await db.select().from(t).where(eq(t.id,1)).get();
    await kv.set('x',row.value); await cache.set('x',7);
    await tasks.enqueue('job',{n:1});
    const response=await fetch('https://example.test',{method:'POST',body:fetch.body.json({a:1})});
    return [await kv.get('x'),await cache.get('x'),await response.json(),response.headers.get('x-test')];
   };`);
  const fetch=createFetch(async(url,opts)=>{
   assert.equal(opts.body,'{"a":1}');
   return new Response('{"ok":true}',{headers:{'x-test':'yes'}});
  });
  const sdk={fetch,db:queryDb(s.db),kv:s.kv,cache:s.cache,tasks:taskQueue(s.db,root)};
  assert.deepEqual(await invokeIsolated(root,'handlers/test',{}, {sdk,wallTimeoutMs:10000}),['hello',7,{ok:true},'yes']);
  assert.equal(s.db.prepare('SELECT value FROM sample').get().value,'hello');
  assert.equal(s.db.prepare('SELECT count(*) n FROM _emu_tasks').get().n,1);
 } finally {s.close(); await rm(root,{recursive:true,force:true});}
});

test('worker CPU budget stops busy loop on Linux',{skip:process.platform!=='linux'},async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'worker-cpu-'));
 try {
  await mkdir(path.join(root,'handlers'));
  await writeFile(path.join(root,'handlers','test.js'),'export default () => { while(true) {} };');
  await assert.rejects(invokeIsolated(root,'handlers/test',{}, {cpuTimeoutMs:100,wallTimeoutMs:10000}),{code:'CPU_TIMEOUT'});
 } finally {await rm(root,{recursive:true,force:true});}
});

test('worker external memory budget rejects a completed allocation',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'worker-external-'));
 try {
  await mkdir(path.join(root,'handlers'));
  await writeFile(path.join(root,'handlers','test.js'),"export default () => { const b=new Uint8Array(32*1024*1024); b.fill(1); return b.length; };");
  await assert.rejects(invokeIsolated(root,'handlers/test',{}, {externalBytes:16*1024*1024,wallTimeoutMs:10000}),{code:'EXTERNAL_MEMORY_LIMIT'});
 } finally {await rm(root,{recursive:true,force:true});}
});
