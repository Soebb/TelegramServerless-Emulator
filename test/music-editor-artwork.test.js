import test from 'node:test';
import assert from 'node:assert/strict';
import { editMp3 } from '../tgcloud/music_editor/lib/id3.js';
import { invoke } from '../src/runtime.js';
import { storage } from '../src/storage.js';
import { InputFile } from '../src/http.js';

const audio=Uint8Array.of(255,251,144,0,1,2,3);
const jpeg=Uint8Array.of(255,216,255,224,1,2,255,217);
const png=Uint8Array.of(137,80,78,71,13,10,26,10);
function frames(bytes) {
  const size=(bytes[6]<<21)|(bytes[7]<<14)|(bytes[8]<<7)|bytes[9];
  const result=[]; let i=10;
  while(i<10+size) {
    const id=String.fromCharCode(...bytes.slice(i,i+4));
    const n=bytes[3]===4 ? (bytes[i+4]<<21)|(bytes[i+5]<<14)|(bytes[i+6]<<7)|bytes[i+7]
      : bytes[i+4]*16777216+(bytes[i+5]<<16)+(bytes[i+6]<<8)+bytes[i+7];
    result.push({id,data:bytes.slice(i+10,i+10+n)}); i+=10+n;
  }
  return {frames:result, audio:bytes.slice(10+size)};
}
test('artwork is embedded and replaced without changing audio',()=>{
  const first=editMp3(audio,{title:'سلام',artist:'Artist',artwork:jpeg,mime:'image/jpeg'});
  const second=editMp3(first,{title:'New',artist:'Other',artwork:png,mime:'image/png'});
  const parsed=frames(second);
  assert.deepEqual(parsed.audio,audio);
  assert.deepEqual(parsed.frames.map(f=>f.id).sort(),['APIC','TIT2','TPE1']);
  const apic=parsed.frames.find(f=>f.id==='APIC').data;
  assert.equal(new TextDecoder().decode(apic.slice(1,10)),'image/png');
  assert.deepEqual(apic.slice(-png.length),png);
  const kept=frames(editMp3(first,{title:'T',artist:'A'}));
  assert.deepEqual(kept.frames.find(f=>f.id==='APIC').data,frames(first).frames.find(f=>f.id==='APIC').data);
});
test('invalid input and unsupported artwork are rejected',()=>{
  assert.throws(()=>editMp3(Uint8Array.of(1,2,3),{title:'T',artist:'A'}));
  assert.throws(()=>editMp3(audio,{title:'T',artist:'A',artwork:jpeg,mime:'image/gif'}));
});
test('conversation accepts cover and sends edited audio',async()=>{
  const s=storage(), sent=[];
  const api={
    async sendMessage(p){sent.push(p);},
    async getFileContent(id){if(id==='audio') return audio; if(id==='cover') return jpeg; throw Error('missing');},
    async sendAudio(p){sent.push(p);}
  };
  const run=m=>invoke('tgcloud','music_editor/handlers/message',{chat:{id:42,type:'private'},from:{id:42},...m},{api:{api,kv:s.kv,InputFile}});
  try {
    await run({audio:{file_id:'audio',mime_type:'audio/mpeg'}});
    await run({text:'Song'}); await run({text:'Title'}); await run({text:'Artist'});
    await run({photo:[{file_id:'cover'}]});
    const out=sent.find(p=>p.audio);
    assert.ok(out); assert.equal(out.audio.filename,'Song.mp3');
    assert.ok(frames(out.audio.bytes).frames.some(f=>f.id==='APIC'));
    assert.equal(await s.kv.get('editor:42'),null);
  } finally {s.close();}
});
test('failed download retains session and releases lock for retry',async()=>{
  const s=storage(); let fail=true, count=0;
  const api={async sendMessage(){},async getFileContent(){if(fail) throw Error('download failed'); return audio;},async sendAudio(){count++;}};
  const run=m=>invoke('tgcloud','music_editor/handlers/message',{chat:{id:42,type:'private'},from:{id:42},...m},{api:{api,kv:s.kv,InputFile},log:{error(){}}});
  try {
    await run({audio:{file_id:'audio'}}); await run({text:'Song'}); await run({text:'Title'}); await run({text:'Artist'});
    await run({text:'/skip'});
    assert.equal((await s.kv.get('editor:42')).step,'artwork');
    assert.equal(await s.kv.get('editing:42'),null);
    fail=false; await run({text:'/skip'}); assert.equal(count,1);
    assert.equal(await s.kv.get('editor:42'),null);
  } finally {s.close();}
});
