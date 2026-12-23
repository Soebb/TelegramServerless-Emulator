import test from 'node:test';
import assert from 'node:assert/strict';
import { invoke } from '../src/runtime.js';
import { storage } from '../src/storage.js';
import { queryDb } from '../src/query.js';
import { InputFile } from '../src/http.js';
import { mockBot } from '../src/mock-bot.js';
test('music demo stores metadata and sends audio', async () => {
  const s=storage(); const bot=mockBot();
  const api={sendAudio:p=>bot.call('sendAudio',p)};
  try {
    await invoke('tgcloud','handlers/music_demo',{chat_id:1,file_id:'f',title:'Song',bytes:[1,2]}, {api:{api,db:queryDb(s.db),InputFile}});
    assert.equal(s.db.prepare('SELECT title FROM demo_tracks WHERE file_id=?').get('f').title,'Song');
    assert.equal(bot.calls[0].params.audio.bytes.length,2);
  } finally {s.close();}
});
test('search demo indexes and returns matching file', async () => {
  const s=storage(); const bot=mockBot(); const api={sendAudio:p=>bot.call('sendAudio',p)};
  const run=p=>invoke('tgcloud','handlers/search_demo',p,{api:{api,db:queryDb(s.db)}});
  try {
    await run({file_id:'a',caption:'Example song'});
    await run({file_id:'b',caption:'Other'});
    const r=await run({chat_id:1,query:'song'});
    assert.equal(r.matches.length,1); assert.equal(bot.calls[0].params.audio,'a');
  } finally {s.close();}
});
