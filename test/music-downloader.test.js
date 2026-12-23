import test from 'node:test';
import assert from 'node:assert/strict';
import { invoke } from '../src/runtime.js';

test('music downloader prototype probes runtime and metadata', async () => {
  const sent=[], requests=[];
  const api={async sendMessage(p){sent.push(p);}};
  const fetch=async url=>{
    requests.push(url);
    return {ok:true,status:200,async json(){return {title:'Track',author_name:'Artist'};}};
  };
  const run=text=>invoke('tgcloud','music_downloader/handlers/message',{chat:{id:42},text},{api:{api,fetch}});
  await run('/probe');
  assert.match(sent.at(-1).text,/WebAssembly/);
  await run('https://www.youtube.com/watch?v=example');
  assert.match(sent.at(-1).text,/metadata test succeeded/);
  assert.match(requests.at(-1),/^https:\/\/www\.youtube\.com\/oembed/);
  await run('https://soundcloud.com/artist/track');
  assert.match(requests.at(-1),/^https:\/\/soundcloud\.com\/oembed/);
  await run('https://example.com/track');
  assert.equal(requests.length,2);
  assert.match(sent.at(-1).text,/not yet available/);
});

test('music downloader handles metadata failure', async () => {
  const sent=[];
  await invoke('tgcloud','music_downloader/handlers/message',{chat:{id:42},text:'https://youtu.be/example'},{
    api:{api:{async sendMessage(p){sent.push(p);}},fetch:async()=>{throw Error('offline');}}
  });
  assert.match(sent[0].text,/failed/);
});
