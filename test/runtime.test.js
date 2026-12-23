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
