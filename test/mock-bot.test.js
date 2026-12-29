import test from 'node:test';
import assert from 'node:assert/strict';
import { mockBot } from '../src/mock-bot.js';
import { InputFile } from '../src/http.js';
test('media upload exposes simulated flood wait without automatic retry', async () => {
  const bot = mockBot({failures:{sendAudio:[{code:429,parameters:{retry_after:2}}]}});
  const payload = {chat_id:123,audio:new InputFile(new Uint8Array([1]),'song.mp3')};
  await assert.rejects(() => bot.call('sendAudio',payload), e => e.code === 429 && e.parameters.retry_after === 2);
  const result = await bot.call('sendAudio',payload);
  assert.equal(result.chat.id,123); assert.equal(bot.calls.length,2);
});
test('file lookup fixture and missing file', async () => {
  const bot=mockBot({files:{abc:{file_path:'audio/file.mp3',file_size:100}}});
  assert.equal((await bot.call('getFile',{file_id:'abc'})).file_size,100);
  await assert.rejects(()=>bot.call('getFile',{file_id:'missing'}),e=>e.code===400);
});
