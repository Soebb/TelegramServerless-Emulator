import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storage } from '../src/storage.js';
import { taskQueue } from '../src/tasks.js';
test('kv isolation, ttl, atomic add and counters', async () => {
  let now=1000;
  const s=storage(':memory:',()=>now);
  try {
    assert.equal(await s.kv.add('lock',1,{ttl:2}),true);
    assert.equal(await s.kv.add('lock',2),false);
    assert.equal(await s.cache.get('lock'),null);
    now+=2001;
    assert.equal(await s.kv.get('lock'),null);
    assert.equal(await s.kv.incr('n'),1);
    assert.equal(await s.kv.incr('n',2),3);
    assert.deepEqual(await s.kv.compareAndSwap('n',2,5),{ok:false,value:3});
    assert.deepEqual(await s.kv.compareAndSwap('n',3,5),{ok:true,value:5});
    await assert.rejects(s.kv.set('bad key',1));
    await assert.rejects(s.kv.set('x',null));
  } finally { s.close(); }
});
test('queue delays and runs once without retries', async () => {
  let now=100000;
  const s=storage(':memory:',()=>now);
  try {
    const q=taskQueue(s.db,'tgcloud',()=>now);
    await q.enqueue('reminder',{x:1},{delay:10});
    assert.deepEqual(await q.drain(()=>assert.fail()),[]);
    now+=10000;
    let calls=0;
    const result=await q.drain(async (name,input,ctx)=>{calls++; assert.equal(name,'tasks/reminder'); assert.equal(input.x,1); assert.equal(ctx.task.name,'reminder');});
    assert.equal(result[0].status,'done');
    assert.equal(calls,1);
    assert.deepEqual(await q.drain(()=>assert.fail()),[]);
    await assert.rejects(q.enqueue('missing'));
  } finally { s.close(); }
});
