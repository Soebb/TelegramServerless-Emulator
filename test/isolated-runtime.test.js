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
