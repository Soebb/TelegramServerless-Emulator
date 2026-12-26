import test from 'node:test';
import assert from 'node:assert/strict';
import { createFetch, InputFile, FormData } from '../src/http.js';
import { botApi, BotApiError } from '../src/bot-api.js';
test('HTTP JSON and streaming response', async () => {
  const f = createFetch(async (_, opt) => {
    assert.equal(opt.headers.get('content-type'), 'application/json');
    assert.equal(opt.body, '{"a":1}');
    return new Response('{"ok":true}');
  });
  const r = await f('https://example.com', {method:'POST', body:f.body.json({a:1})});
  assert.deepEqual(await r.json(), {ok:true});
  await assert.rejects(() => r.text(), /consumed/);
});
test('multipart nested files and API errors', async () => {
  const api = botApi({token:'test', transport:async (_, opt) => {
    assert.ok(opt.body instanceof globalThis.FormData);
    assert.equal(opt.body.get('file1').name, 'a.mp3');
    assert.equal(JSON.parse(opt.body.get('media'))[0].media, 'attach://file1');
    return Response.json({ok:false,error_code:429,description:'Too Many Requests',parameters:{retry_after:3}});
  }});
  await assert.rejects(() => api.sendMediaGroup({chat_id:123,media:[{type:'audio',media:new InputFile(new Uint8Array([1]),'a.mp3')},{type:'audio',media:'existing-file-id'}]}), e => e instanceof BotApiError && e.code===429 && e.parameters.retry_after===3);
});
test('download file stream', async () => {
  const api = botApi({token:'test',transport:async url => url.includes('/getFile') ? Response.json({ok:true,result:{file_path:'a',file_unique_id:'u'}}) : new Response(new Uint8Array([1,2]))});
  assert.deepEqual(await api.getFileContent('id'),new Uint8Array([1,2]));
});
