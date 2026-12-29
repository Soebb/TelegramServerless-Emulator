import test from 'node:test';
import assert from 'node:assert/strict';
import {storage} from '../src/storage.js';

test('consistent reads and listings share a sliding rate limit',async()=>{
 let now=0; const s=storage(':memory:',()=>now,{kvRateCount:2,kvRateWindowMs:2500});
 try {
  await s.kv.set('a','value');
  assert.equal(await s.kv.get('a',{consistent:true}),'value');
  assert.deepEqual((await s.kv.list()).keys,['a']);
  await assert.rejects(s.kv.entries(),e=>e.type==='RATE_LIMITED' && e.parameters.retry_after===3);
  assert.equal(await s.kv.get('a'),'value');
  await s.kv.set('b','other');
  now=1500;
  await assert.rejects(s.kv.get('a',{consistent:true}),e=>e.type==='RATE_LIMITED' && e.parameters.retry_after===1);
  now=2500;
  assert.equal(await s.kv.get('a',{consistent:true}),'value');
  assert.deepEqual((await s.kv.entries()).entries,[['a','value'],['b','other']]);
  assert.equal(await s.cache.get('a',{consistent:true}),null);
 } finally {s.close();}
});
test('rate limit configuration must be complete and positive',()=>{
 for(const limits of [{kvRateCount:1},{kvRateWindowMs:1000},{kvRateCount:0,kvRateWindowMs:1000}])
  assert.throws(()=>storage(':memory:',()=>0,limits),RangeError);
});
