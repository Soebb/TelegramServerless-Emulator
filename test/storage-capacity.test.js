import test from 'node:test';
import assert from 'node:assert/strict';
import {storage} from '../src/storage.js';

test('KV capacity preserves existing data and permits overwrites and deletes',async()=>{
 const s=storage(':memory:',()=>0,{kvBytes:12});
 try {
  await s.kv.set('a','1234');
  await assert.rejects(s.kv.set('b','1234'),e=>e.type==='LIMIT_EXCEEDED' && e.parameters.limit==='storage');
  assert.equal(await s.kv.get('a'),'1234');
  await s.kv.set('a','x'); await s.kv.set('b','y');
  assert.equal(await s.kv.delete('a'),true);
  assert.equal(await s.kv.get('b'),'y');
 } finally {s.close();}
});
test('cache evicts least recently used and respects separate capacity',async()=>{
 const s=storage(':memory:',()=>0,{cacheBytes:12,kvBytes:20});
 try {
  await s.cache.set('a','x'); await s.cache.set('b','y');
  await s.cache.get('a');
  await s.cache.set('c','z');
  assert.equal(await s.cache.get('b'),null);
  assert.equal(await s.cache.get('a'),'x');
  assert.equal(await s.cache.get('c'),'z');
  await assert.rejects(s.cache.set('big','123456789012'),e=>e.type==='LIMIT_EXCEEDED');
  assert.equal(await s.cache.get('a'),'x');
  await s.kv.set('b','independent');
 } finally {s.close();}
});
test('expired entries do not consume quota',async()=>{
 let now=0; const s=storage(':memory:',()=>now,{kvBytes:6});
 try {await s.kv.set('a','x',{ttl:1}); now=1001; await s.kv.set('b','y'); assert.equal(await s.kv.get('a'),null);}
 finally {s.close();}
});
