import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storage, KvError, CacheError } from '../src/storage.js';
import { taskQueue, TaskError } from '../src/tasks.js';
import { cronMatches, scheduler } from '../src/schedules.js';

test('KV pagination, expiry, prefix and bigint', async () => {
  let now=1000;
  const s=storage(':memory:',()=>now);
  try {
    await s.kv.set('a:1',1); await s.kv.set('a:2',2,{ttl:1});
    await s.kv.set('a:3',9007199254740993n); await s.kv.set('b:1',4);
    const p=await s.kv.list({prefix:'a:',limit:2});
    assert.deepEqual(p.keys,['a:1','a:2']); assert.ok(p.cursor);
    now+=1001;
    const q=await s.kv.entries({prefix:'a:',cursor:p.cursor,bigint:true});
    assert.deepEqual(q,{entries:[['a:3',9007199254740993n]],cursor:null});
    assert.equal(await s.kv.incr('a:3',2,{bigint:true}),9007199254740995n);
    assert.equal(await s.kv.get('a:3',{bigint:true}),9007199254740995n);
    assert.equal(await s.cache.list,undefined);
    await assert.rejects(s.kv.list({limit:1001}),e=>e instanceof KvError && e.type==='LIMIT_EXCEEDED');
    await assert.rejects(s.cache.set('bad key',1),e=>e instanceof CacheError);
  } finally { s.close(); }
});

test('UTC cron and persistent tick deduplication', async () => {
  let now=Date.parse('2026-12-28T06:00:00Z');
  assert.equal(cronMatches('*/15 6 * DEC MON',now),true);
  assert.equal(cronMatches('1 6 * * *',now),false);
  assert.throws(()=>cronMatches('@daily',now));
  const s=storage(':memory:',()=>now);
  try {
    const sch=scheduler(s.db,{schedules:{daily:{task:'reminder',cron:'0 6 * * *',input:{x:1}}}},()=>now);
    let count=0;
    const run=async (name,input,ctx)=>{count++; assert.equal(name,'tasks/reminder'); assert.equal(input.x,1); assert.equal(ctx.task.schedule.name,'daily');};
    assert.equal((await sch.tick(run))[0].status,'done');
    assert.deepEqual(await sch.tick(run),[]); assert.equal(count,1);
    now+=86400000; assert.equal((await sch.tick(run))[0].status,'done');
  } finally { s.close(); }
});

test('local pending and input limits', async () => {
  const s=storage();
  try {
    const q=taskQueue(s.db,'tgcloud',()=>100000,'',{maxPending:1,maxInputBytes:100});
    await q.enqueue('reminder',{x:1});
    await assert.rejects(q.enqueue('reminder',{}),e=>e instanceof TaskError && e.type==='LIMIT_EXCEEDED');
    await q.drain(async()=>{});
    await assert.rejects(q.enqueue('reminder',{x:'a'.repeat(101)}),e=>e.type==='LIMIT_EXCEEDED');
    await q.enqueue('reminder',{});
  } finally { s.close(); }
});
