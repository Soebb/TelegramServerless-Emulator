import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { invokeIsolated } from '../src/isolated-runtime.js';

test('standalone isolated handler returns a result', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'isolated-'));
  try {
    await mkdir(path.join(root, 'handlers'));
    await writeFile(path.join(root, 'handlers', 'test.js'),
      'export default async (payload, {update}) => payload.n + update.n;');
    assert.equal(await invokeIsolated(root, 'handlers/test', {n: 2},
      {update: {n: 3}, wallTimeoutMs: 10000}), 5);
  } finally { await rm(root, {recursive: true, force: true}); }
});

test('isolated handler is stopped on wall timeout', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'isolated-'));
  try {
    await mkdir(path.join(root, 'handlers'));
    await writeFile(path.join(root, 'handlers', 'test.js'),
      'export default () => { while (true) {} };');
    await assert.rejects(invokeIsolated(root, 'handlers/test', {}, {wallTimeoutMs: 1000}),
      {code: 'WALL_TIMEOUT'});
  } finally { await rm(root, {recursive: true, force: true}); }
});

test('isolated worker calls host Bot API and propagates errors', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'isolated-api-'));
  try {
    await mkdir(path.join(root, 'handlers'));
    await writeFile(path.join(root, 'handlers', 'test.js'),
      `import {api} from 'sdk';
       export default async () => {
         const result = await api.sendMessage({chat_id: 1, text: 'hello'});
         try { await api.fail({}); } catch (e) { return [result.message_id, e.code]; }
       };`);
    const api = {
      async sendMessage(p) { assert.equal(p.text, 'hello'); return {message_id: 42}; },
      async fail() { throw Object.assign(new Error('test failure'), {code: 429}); }
    };
    assert.deepEqual(await invokeIsolated(root, 'handlers/test', {}, {api, wallTimeoutMs: 10000}), [42,429]);
  } finally { await rm(root, {recursive:true, force:true}); }
});
