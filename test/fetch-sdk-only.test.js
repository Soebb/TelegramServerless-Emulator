import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {invoke} from '../src/runtime.js';
test('fetch is absent globally and available through sdk/fetch',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'emu-fetch-'));
 try {
  await fs.mkdir(path.join(root,'handlers'));
  await fs.writeFile(path.join(root,'handlers','message.js'),"import {fetch as sdkFetch} from 'sdk/fetch'; export default () => [typeof globalThis.fetch, typeof sdkFetch];");
  const fetch=()=>{};
  const result=await invoke(root,'handlers/message',{}, {api:{fetch},modules:{'sdk/fetch':{fetch}}});
  assert.deepEqual(Array.from(result),['undefined','function']);
 } finally {await fs.rm(root,{recursive:true,force:true});}
});
