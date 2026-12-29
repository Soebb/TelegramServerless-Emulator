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

test('serverless retry without a timer propagates 429', async () => {
  const { readFile } = await import('node:fs/promises');
  const vm = await import('node:vm');
  const source = await readFile(new URL('../src/retry.js', import.meta.url), 'utf8');
  const context = vm.createContext({});
  const mod = new vm.SourceTextModule(source, { context });
  await mod.link(() => { throw Error('unexpected import'); });
  await mod.evaluate();
  let attempts = 0;
  const error = { code: 429, parameters: { retry_after: 1 } };
  await assert.rejects(mod.namespace.withFloodWait(async () => { attempts++; throw error; }), e => e === error);
  assert.equal(attempts, 1);
});

test('retry respects maximum wait and retry count', async () => {
  const { withFloodWait } = await import('../src/retry.js');
  const error = { code: 429, parameters: { retry_after: 2 } };
  let attempts = 0, waits = 0;
  await assert.rejects(withFloodWait(async () => { attempts++; throw error; }, {
    maxWaitSeconds: 1, sleep: async () => { waits++; }
  }), e => e === error);
  assert.equal(attempts, 1);
  assert.equal(waits, 0);
});
