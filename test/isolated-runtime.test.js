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


test('standalone worker follows the same bare-V8 global rules', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'isolated-globals-'));
  try {
    await mkdir(path.join(root, 'handlers'));
    await writeFile(path.join(root, 'handlers', 'probe.js'), `
      export default () => ({
        allowed: ['console','TextEncoder','TextDecoder','crypto','WebAssembly','Intl','Uint8Array']
          .map(k => typeof globalThis[k]),
        forbidden: ['fetch','setTimeout','setInterval','queueMicrotask','structuredClone',
          'URL','URLSearchParams','atob','btoa','AbortController','Blob','Headers',
          'ReadableStream','process','Buffer']
          .map(k => typeof globalThis[k])
      });
    `);
    const result = await invokeIsolated(root, 'handlers/probe', {}, {wallTimeoutMs:10000});
    assert.deepEqual(Array.from(result.allowed), ['object','function','function','object','object','object','function']);
    assert.deepEqual(Array.from(result.forbidden), Array(15).fill('undefined'));
  } finally { await rm(root, {recursive:true, force:true}); }
});


test('standalone worker rejects Node built-ins and dynamic import', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'isolated-import-rules-'));
  try {
    await mkdir(path.join(root, 'handlers'));
    await writeFile(path.join(root, 'handlers', 'builtin.js'), "import fs from 'node:fs'; export default () => fs;");
    await assert.rejects(invokeIsolated(root, 'handlers/builtin', {}, {wallTimeoutMs:10000}), /Unsupported import: node:fs/);
    await writeFile(path.join(root, 'handlers', 'dynamic.js'), "export default async () => import('node:fs');");
    await assert.rejects(invokeIsolated(root, 'handlers/dynamic', {}, {wallTimeoutMs:10000}), /dynamic import callback/i);
  } finally { await rm(root, {recursive:true, force:true}); }
});
