import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { invoke } from '../src/runtime.js';
import { invokeIsolated } from '../src/isolated-runtime.js';

for (const mode of ['normal', 'worker']) {
  test(mode + ': WebAssembly and retry SDK', async () => {
    const root = await mkdtemp(join(tmpdir(), 'tgcloud-wasm-'));
    try {
      await mkdir(join(root, 'handlers'));
      await writeFile(join(root, 'handlers', 'probe.js'), `
        import { withFloodWait } from 'sdk/retry';
        import { BotApiError } from 'sdk/api';
        export default async function () {
          const instance = await WebAssembly.instantiate(new Uint8Array([0,97,115,109,1,0,0,0]));
          let attempts = 0, waited = 0;
          const result = await withFloodWait(async () => {
            if (++attempts === 1) throw {code:429,parameters:{retry_after:1}};
            return 42;
          }, {sleep: async ms => { waited = ms; }});
          return [instance.instance instanceof WebAssembly.Instance, typeof BotApiError, result, attempts, waited];
        }`);
      const result = mode === 'worker'
        ? await invokeIsolated(root, 'handlers/probe', {}, {sdk:{},api:{},wallTimeoutMs:10000})
        : await invoke(root, 'handlers/probe', {}, {api:{},modules:{
            'sdk/retry': await import('../src/retry.js'),
            'sdk/api': {BotApiError:(await import('../src/bot-api.js')).BotApiError}
          }});
      assert.deepEqual(Array.from(result), [true, 'function', 42, 2, 1000]);
    } finally { await rm(root, {recursive:true,force:true}); }
  });
}
