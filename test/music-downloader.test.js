import test from 'node:test';
import assert from 'node:assert/strict';
import { invoke as runtimeInvoke } from '../src/runtime.js';
import path from 'node:path';
// These tests exercise handler routing and metadata, not audio decoding.
const converter = path.resolve('tgcloud/music_downloader/lib/audiojs/converter.js');
function invoke(root, name, payload, options) {
  return runtimeInvoke(root, name, payload, {
    ...options,
    modules: { ...options.modules, [converter]: {
      convertToMp3: async () => ({ bytes: Uint8Array.of(255, 251, 1, 2) })
    } }
  });
}
import { InputFile } from '../src/http.js';

test('SoundCloud handler sends tagged MP3', async () => {
  const sent=[];
  const id='a'.repeat(32);
  const bytes=Uint8Array.of(255,251,1,2);
  const fetch=async url=>{
    if(url==='https://on.soundcloud.com/mHbEcio68u4bKpKeXT') return {ok:true,url:'https://soundcloud.com/artist/track'};
    if(url==='https://soundcloud.com/') return {ok:true,async text(){return 'https://a-v2.sndcdn.com/assets/test.js';}};
    if(url.endsWith('/test.js')) return {ok:true,async text(){return 'client_id:"'+id+'"';}};
    if(url.includes('/resolve?')) return {ok:true,async json(){return {kind:'track',title:'Song',user:{username:'Artist'},media:{transcodings:[{url:'https://api-v2.soundcloud.com/stream',format:{protocol:'progressive',mime_type:'audio/mpeg'}}]}};}};
    if(url.includes('/stream?')) return {ok:true,async json(){return {url:'https://media.sndcdn.com/audio'};}};
    if(url==='https://media.sndcdn.com/audio') return {ok:true,body:{async *[Symbol.asyncIterator](){yield bytes;}}};
    throw Error('Unexpected URL '+url);
  };
  const api={async sendAudio(p){sent.push(p);},async sendMessage(p){sent.push(p);}};
  await invoke('tgcloud','music_downloader/handlers/message',{chat:{id:42},text:'https://soundcloud.com/artist/track'},{api:{api,fetch,InputFile}});
  assert.equal(sent.length,1);
  assert.ok(sent[0].audio instanceof InputFile,JSON.stringify(sent[0]));
  assert.equal(sent[0].title,'Song');
  assert.equal(sent[0].performer,'Artist');
  assert.equal(new TextDecoder().decode(sent[0].audio.bytes.slice(0,3)),'ID3');
  sent.length=0;
  await invoke('tgcloud','music_downloader/handlers/message',{chat:{id:42},text:'https://on.soundcloud.com/mHbEcio68u4bKpKeXT'},{api:{api,fetch,InputFile}});
  assert.equal(sent.length,1);
  assert.ok(sent[0].audio instanceof InputFile,JSON.stringify(sent[0]));
});

test('probe and metadata fallback',async()=>{
 const sent=[];
 const api={async sendMessage(p){sent.push(p);}};
 const fetch=async()=>({ok:true,async json(){return {title:'Track',author_name:'Artist'};}});
 const run=text=>invoke('tgcloud','music_downloader/handlers/message',{chat:{id:42},text},{api:{api,fetch,InputFile}});
 await run('/probe');assert.match(sent.at(-1).text,/WebAssembly/);
 await run('http://youtu.be/example');assert.match(sent.at(-1).text,/metadata test succeeded/);
});

test('SoundCloud HLS fragmented MP4 fallback', async()=>{
 const sent=[], id='a'.repeat(32);
 const fetch=async url=>{
  if(url==='https://soundcloud.com/')return {ok:true,async text(){return 'https://a-v2.sndcdn.com/assets/test.js';}};
  if(url.endsWith('/test.js'))return {ok:true,async text(){return 'client_id:"'+id+'"';}};
  if(url.includes('/resolve?'))return {ok:true,async json(){return {kind:'track',title:'Song',user:{username:'Artist'},media:{transcodings:[{url:'https://api-v2.soundcloud.com/stream',format:{protocol:'hls',mime_type:'audio/mp4; codecs="mp4a.40.2"'}}]}};}};
  if(url.includes('/stream?'))return {ok:true,async json(){return {url:'https://playback.media-streaming.soundcloud.cloud/list.m3u8'};}};
  if(url.endsWith('/list.m3u8'))return {ok:true,async text(){return '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:2,\npart.m4s\n#EXT-X-ENDLIST';}};
  if(url.endsWith('/init.mp4')||url.endsWith('/part.m4s'))return {ok:true,body:{async *[Symbol.asyncIterator](){yield Uint8Array.of(url.endsWith('/init.mp4')?1:2);}}};
  throw Error('Unexpected URL '+url);
 };
 const api={async sendAudio(p){sent.push(p);},async sendMessage(p){sent.push(p);}};
 await invoke('tgcloud','music_downloader/handlers/message',{chat:{id:42},text:'https://soundcloud.com/artist/track'},{api:{api,fetch,InputFile}});
 assert.ok(sent[0]?.audio instanceof InputFile,JSON.stringify(sent[0]));
 assert.equal(sent[0].audio.filename,'track.mp3');
 assert.equal(new TextDecoder().decode(sent[0].audio.bytes.slice(0,3)),'ID3');
});


test('YouTube handler converts direct AAC to tagged MP3', async()=>{
 const sent=[],audio=Uint8Array.of(0,0,0,24,102,116,121,112);
 const headers={get(name){return name==='content-type'?'audio/mp4':null}};
 const fetch=async(url,options={})=>{
  if(url==='https://www.youtube.com/watch?v=abcdefghijk')return{ok:true,async text(){return '"INNERTUBE_API_KEY":"test-key","INNERTUBE_CLIENT_VERSION":"test-version"'}};
  if(url.startsWith('https://www.youtube.com/youtubei/v1/player?'))return{ok:true,async json(){return{playabilityStatus:{status:'OK'},videoDetails:{title:'Test Song',author:'Test Artist'},streamingData:{adaptiveFormats:[{url:'https://rr1---sn.googlevideo.com/audio',mimeType:'audio/mp4; codecs="mp4a.40.2"',bitrate:128000}]}}}};
  if(url==='https://rr1---sn.googlevideo.com/audio')return{ok:true,headers,body:{async *[Symbol.asyncIterator](){yield audio}}};
  if(url==='https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg')return{ok:true,headers:{get(){return'image/jpeg'}},body:{async *[Symbol.asyncIterator](){yield Uint8Array.of(1,2,3)}}};
  throw Error('Unexpected URL '+url+' '+options.method);
 };
 const api={async sendAudio(p){sent.push(p)},async sendMessage(p){sent.push(p)}};
 await invoke('tgcloud','music_downloader/handlers/message',{chat:{id:42},text:'https://youtu.be/abcdefghijk'},{api:{api,fetch,InputFile}});
 assert.equal(sent.length,1);
 assert.ok(sent[0].audio instanceof InputFile,JSON.stringify(sent[0]));
 assert.equal(sent[0].audio.filename,'track.mp3');
 assert.equal(new TextDecoder().decode(sent[0].audio.bytes.slice(0,3)),'ID3');
 assert.equal(sent[0].title,'Test Song');
 assert.equal(sent[0].performer,'Test Artist');
 assert.ok(sent[0].thumbnail instanceof InputFile);
});



test('YouTube reports per-client access restrictions across all public InnerTube clients', async () => {
  const sent = [];
  const clients = [];
  const fetch = async (url, options = {}) => {
    if (url === 'https://www.youtube.com/watch?v=abcdefghijk') {
      return {
        ok: true,
        async text() {
          return '"INNERTUBE_API_KEY":"test-key","INNERTUBE_CLIENT_VERSION":"test-version"';
        },
      };
    }
    if (url.startsWith('https://www.youtube.com/youtubei/v1/player?')) {
      const body = JSON.parse(options.body);
      clients.push(body.context.client.clientName);
      return {
        ok: true,
        async json() {
          return {
            playabilityStatus: {
              status: 'LOGIN_REQUIRED',
              reason: "Sign in to confirm you're not a bot",
            },
          };
        },
      };
    }
    throw Error('Unexpected URL ' + url);
  };
  const api = {
    async sendMessage(payload) { sent.push(payload); },
    async sendAudio(payload) { sent.push(payload); },
  };

  await invoke(
    'tgcloud',
    'music_downloader/handlers/message',
    { chat: { id: 42 }, text: 'https://youtu.be/abcdefghijk' },
    { api: { api, fetch, InputFile } },
  );

  assert.deepEqual(clients, ['ANDROID', 'WEB']);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /YouTube player: ANDROID: LOGIN_REQUIRED, streaming=false, AAC=0, HLS=false/);
  assert.match(sent[0].text, /WEB: LOGIN_REQUIRED, streaming=false, AAC=0, HLS=false/);
  assert.match(sent[0].text, /Sign in to confirm/);
});
