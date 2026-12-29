import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { invoke } from '../src/runtime.js';
import { invokeIsolated } from '../src/isolated-runtime.js';

for (const mode of ['normal', 'worker']) {
  test(mode + ': WebAssembly and SDK imports', async () => {
    const root = await mkdtemp(join(tmpdir(), 'tgcloud-wasm-'));
    try {
      await mkdir(join(root, 'handlers'));
      await writeFile(join(root, 'handlers', 'probe.js'), `
        import { BotApiError } from 'sdk/api';
        export default async function () {
          const instance = await WebAssembly.instantiate(new Uint8Array([0,97,115,109,1,0,0,0]));
          return [instance.instance instanceof WebAssembly.Instance, typeof BotApiError];
        }`);
      const result = mode === 'worker'
        ? await invokeIsolated(root, 'handlers/probe', {}, {sdk:{},api:{},wallTimeoutMs:10000})
        : await invoke(root, 'handlers/probe', {}, {api:{},modules:{
            'sdk/api': {BotApiError:(await import('../src/bot-api.js')).BotApiError}
          }});
      assert.deepEqual(Array.from(result), [true, 'function']);
    } finally { await rm(root, {recursive:true,force:true}); }
  });
}


for (const mode of ['normal', 'worker']) {
  test(mode + ': undocumented retry SDK is unavailable', async () => {
    const root = await mkdtemp(join(tmpdir(), 'tgcloud-sdk-'));
    try {
      await mkdir(join(root, 'handlers'));
      await writeFile(join(root, 'handlers', 'probe.js'), "import { withFloodWait } from 'sdk/retry'; export default () => withFloodWait;");
      const run = mode === 'worker'
        ? () => invokeIsolated(root, 'handlers/probe', {}, {sdk:{},api:{},wallTimeoutMs:10000})
        : () => invoke(root, 'handlers/probe', {});
      await assert.rejects(run, /Unsupported import: sdk\/retry/);
    } finally { await rm(root, {recursive:true,force:true}); }
  });
}
