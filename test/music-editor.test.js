import test from 'node:test';
import assert from 'node:assert/strict';
import { invoke } from '../src/runtime.js';
import { storage } from '../src/storage.js';
import { InputFile } from '../src/http.js';
test('MusicEditorBot conversation and MP3 output', async () => {
  const s=storage(), sent=[];
  const audio=Uint8Array.of(255,251,1,2,3,4);
  const api={
    async sendMessage(p){sent.push({method:'message',...p});},
    async getFileContent(id){assert.equal(id,'audio'); return audio;},
    async sendAudio(p){sent.push({method:'audio',...p});}
  };
  const run=m=>invoke('tgcloud','music_editor/handlers/message',{chat:{id:42,type:'private'},from:{id:42},...m},{api:{api,kv:s.kv,InputFile}});
  try {
    await run({audio:{file_id:'audio',mime_type:'audio/mpeg'}});
    await run({text:'Track'}); await run({text:'Title'}); await run({text:'Artist'}); await run({text:'/skip'});
    const output=sent.find(x=>x.method==='audio');
    assert.ok(output); assert.equal(output.audio.filename,'Track.mp3');
    assert.equal(output.title,'Title'); assert.equal(output.performer,'Artist');
    assert.equal(String.fromCharCode(...output.audio.bytes.slice(0,3)),'ID3');
    assert.equal(await s.kv.get('editor:42'),null);
  } finally {s.close();}
});
test('MusicEditorBot cancel clears session', async () => {
  const s=storage(), api={async sendMessage(){}};
  const run=m=>invoke('tgcloud','music_editor/handlers/message',{chat:{id:42,type:'private'},from:{id:42},...m},{api:{api,kv:s.kv,InputFile}});
  try {await run({audio:{file_id:'a'}}); await run({text:'/cancel'}); assert.equal(await s.kv.get('editor:42'),null);}
  finally{s.close();}
});
