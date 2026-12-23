import test from 'node:test';
import assert from 'node:assert/strict';
import { withFloodWait } from '../src/retry.js';
test('retry 429 using retry_after', async () => {
  let calls = 0; const waits = [];
  const result = await withFloodWait(async () => {
    if (++calls < 3) throw Object.assign(new Error('rate limited'), {code:429,parameters:{retry_after:2}});
    return 'ok';
  }, {sleep:async ms => waits.push(ms)});
  assert.equal(result,'ok'); assert.deepEqual(waits,[2000,2000]);
});
test('do not retry other errors or excessive waits', async () => {
  for (const error of [Object.assign(new Error(),{code:400}),Object.assign(new Error(),{code:429,parameters:{retry_after:100}})]) {
    let calls=0;
    await assert.rejects(() => withFloodWait(async () => {calls++; throw error;},{maxWaitSeconds:5,sleep:async () => {throw Error('unexpected sleep');}}), e=>e===error);
    assert.equal(calls,1);
  }
});
test('retry budget exhausted', async () => {
  let calls=0;
  await assert.rejects(() => withFloodWait(async () => {calls++; throw Object.assign(Error('limited'),{code:429,parameters:{retry_after:0}});},{maxRetries:2,sleep:async()=>{}}),/limited/);
  assert.equal(calls,3);
});
