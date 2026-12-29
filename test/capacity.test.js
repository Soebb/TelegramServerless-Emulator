import test from 'node:test';
import assert from 'node:assert/strict';
import { concurrencyGate, limitApi } from '../src/capacity.js';
import { storage } from '../src/storage.js';

test('gate rejects excess requests and releases slots on success and failure', async () => {
  const gate = concurrencyGate(2);
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const api = limitApi({ wait: () => pending, fail: async () => { throw Error('failed'); } }, gate);
  const a = api.wait(), b = api.wait();
  assert.equal(gate.active, 2);
  await assert.rejects(api.wait(), { code: 'CONCURRENCY_LIMIT' });
  release(42);
  assert.deepEqual(await Promise.all([a,b]), [42,42]);
  await assert.rejects(api.fail(), /failed/);
  assert.equal(gate.active, 0);
});

test('SQLite page limit prevents growth', () => {
  const s = storage();
  try {
    const pages = s.db.prepare('PRAGMA page_count').get().page_count;
    s.db.exec('PRAGMA max_page_count=' + (pages + 2));
    s.db.exec('CREATE TABLE capacity_test (data BLOB)');
    assert.throws(() => s.db.prepare('INSERT INTO capacity_test VALUES (zeroblob(1000000))').run(), /full/i);
  } finally { s.close(); }
});
