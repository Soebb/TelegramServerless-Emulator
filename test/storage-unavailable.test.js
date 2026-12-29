import test from 'node:test';
import assert from 'node:assert/strict';
import {storage} from '../src/storage.js';
test('KV outage fails requests without mutation and recovers',async()=>{
 const s=storage(':memory:',()=>0,{kvUnavailableRequests:2});
 try {
  await assert.rejects(s.kv.set('a','x'),e=>e.type==='UNAVAILABLE');
  await assert.rejects(s.kv.list(),e=>e.type==='UNAVAILABLE');
  assert.equal(await s.kv.get('a'),null);
  await s.kv.set('a','x');
  assert.equal(await s.kv.get('a'),'x');
  await s.cache.set('a','y');
  assert.equal(await s.cache.get('a'),'y');
 } finally{s.close();}
});
