import test from 'node:test';
import assert from 'node:assert/strict';
import { botApi, BotApiValidationError } from '../src/bot-api.js';
import { validateBotApi } from '../src/bot-api-validation.js';
import { InputFile } from '../src/http.js';

test('invalid requests fail before mock or live dispatch', async () => {
  let calls = 0;
  for (const token of [undefined, 'test']) {
    const api = botApi({token, mock: async () => { calls++; }, transport: async () => { calls++; }});
    await assert.rejects(() => api.sendMessage({chat_id: 1}), e =>
      e instanceof BotApiValidationError && e.field === 'text' && e.code === 400);
    await assert.rejects(() => api.getFile({file_id: 123}), /file_id/);
  }
  assert.equal(calls, 0);
});

test('accepts chat usernames, files, optional fields and unknown methods', async () => {
  const calls = [];
  const api = botApi({mock: async (method, params) => { calls.push({method, params}); return true; }});
  assert.equal(await api.sendMessage({chat_id:'@channel',text:'hello',future_field:1}), true);
  assert.equal(await api.sendAudio({chat_id:123,audio:new InputFile(new Uint8Array([1]),'a.mp3')}), true);
  assert.equal(await api.futureMethod({anything:1}), true);
  assert.equal(calls.length, 3);
  validateBotApi('SENDMESSAGE', {chat_id:1,text:'hello'});
});

test('checks media group size, edit targets and optional types', () => {
  assert.throws(() => validateBotApi('sendMediaGroup',{chat_id:1,media:[{}]}), /2 to 10/);
  assert.throws(() => validateBotApi('editMessageCaption',{caption:'x'}), /target/);
  assert.doesNotThrow(() => validateBotApi('editMessageCaption',{inline_message_id:'id',caption:'x'}));
  assert.throws(() => validateBotApi('sendMessage',{chat_id:1,text:'x',protect_content:'yes'}), /protect_content/);
  assert.throws(() => validateBotApi('sendMessage',null), /params/);
});
