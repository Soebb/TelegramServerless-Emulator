import { test } from 'node:test';
import assert from 'node:assert/strict';
import { invoke } from '../src/runtime.js';
test('message handler sends an echo', async () => {
  const calls = [];
  await invoke('tgcloud', 'handlers/message', { chat: { id: 42 }, text: 'hello' }, {
    api: { api: { sendMessage: async p => calls.push(p) } }
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].chat_id, 42);
  assert.equal(calls[0].text, 'You said: hello');
});
test('rejects unsupported imports', async () => {
  await assert.rejects(invoke('tgcloud', 'handlers/missing', {}));
});

test('network is available through sdk, not global fetch', async () => {
  const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const root = await mkdtemp(join(tmpdir(), 'tgcloud-runtime-'));
  try {
    await mkdir(join(root, 'handlers'));
    await writeFile(join(root, 'handlers', 'probe.js'),
      "import { fetch } from 'sdk'; export default function () { return [typeof globalThis.fetch, typeof fetch]; }");
    const result = await invoke(root, 'handlers/probe', {}, { api: { fetch: async () => {} } });
    assert.deepEqual(Array.from(result), ['undefined', 'function']);
  } finally { await rm(root, { recursive: true, force: true }); }
});


test('runtime exposes only the documented platform globals', async () => {
  const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const root = await mkdtemp(join(tmpdir(), 'tgcloud-globals-'));
  try {
    await mkdir(join(root, 'handlers'));
    await writeFile(join(root, 'handlers', 'probe.js'), `
      export default () => ({
        allowed: ['console','TextEncoder','TextDecoder','crypto','WebAssembly','Intl','Uint8Array']
          .map(k => typeof globalThis[k]),
        forbidden: ['fetch','setTimeout','setInterval','queueMicrotask','structuredClone',
          'URL','URLSearchParams','atob','btoa','AbortController','Blob','Headers',
          'ReadableStream','process','Buffer']
          .map(k => typeof globalThis[k])
      });
    `);
    const result = await invoke(root, 'handlers/probe', {});
    assert.deepEqual(Array.from(result.allowed), ['object','function','function','object','object','object','function']);
    assert.deepEqual(Array.from(result.forbidden), Array(15).fill('undefined'));
  } finally { await rm(root, { recursive: true, force: true }); }
});


test('rejects Node built-ins and dynamic import', async () => {
  const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const root = await mkdtemp(join(tmpdir(), 'tgcloud-import-rules-'));
  try {
    await mkdir(join(root, 'handlers'));
    await writeFile(join(root, 'handlers', 'builtin.js'), "import fs from 'node:fs'; export default () => fs;");
    await assert.rejects(invoke(root, 'handlers/builtin', {}), /Unsupported import: node:fs/);
    await writeFile(join(root, 'handlers', 'dynamic.js'), "export default async () => import('node:fs');");
    await assert.rejects(invoke(root, 'handlers/dynamic', {}), /dynamic import callback/i);
  } finally { await rm(root, { recursive: true, force: true }); }
});
