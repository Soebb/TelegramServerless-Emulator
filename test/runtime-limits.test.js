import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { invoke } from '../src/runtime.js';

test('optional VM timeout stops synchronous handler', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'emu-limits-'));
  try {
    await fs.mkdir(path.join(root, 'handlers'));
    await fs.writeFile(path.join(root, 'handlers', 'spin.js'), 'export default function () { while (true) {} }');
    await assert.rejects(invoke(root, 'handlers/spin', {}, { cpuTimeoutMs: 50 }), /timed out/);
    await fs.writeFile(path.join(root, 'handlers', 'ok.js'), 'export default async function (p) { return p.value + 1; }');
    assert.equal(await invoke(root, 'handlers/ok', { value: 2 }, { cpuTimeoutMs: 1000 }), 3);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
