import { api, InputFile, fetch } from 'sdk';
import { soundcloudTrack } from '../lib/soundcloud.js';
import { editMp3 } from '../lib/id3.js';
import { inspectSource } from '../lib/source-probe.js';
export default async function(message){
 if(!message?.chat?.id||!message.text)return;
 const chat_id=message.chat.id,input=message.text.trim();
 if(input.split(/\s+/)[0].split('@')[0]==='/probe'){
  const f=['WebAssembly','Worker','TextEncoder','TextDecoder','Uint8Array','URL','ReadableStream','Buffer','process'];
  await api.sendMessage({chat_id,text:f.map(n=>n+': '+typeof globalThis[n]).join('\n')});return;
 }
 if(/^https:\/\/(?:www\.|on\.)?soundcloud\.com\//i.test(input)){
  try{
   const t=await soundcloudTrack(input);let artwork,mime;
   if(t.artwork){try{
    const u=new URL(t.artwork);
    if(u.protocol==='https:'&&u.hostname.endsWith('.sndcdn.com')){
     const r=await fetch(u.toString());mime=r.headers.get('content-type')?.split(';')[0];
     if(r.ok&&(mime==='image/jpeg'||mime==='image/png')){
      let n=0;const parts=[];for await(const p of r.body){n+=p.length;if(n>2000000)throw new Error('Cover too large');parts.push(p);}
      artwork=new Uint8Array(n);let i=0;for(const p of parts){artwork.set(p,i);i+=p.length;}
     }
    }
   }catch{artwork=undefined;}}
   const bytes=t.format==='m4a'?t.bytes:editMp3(t.bytes,{title:t.title,artist:t.artist,artwork,mime});
   await api.sendAudio({chat_id,audio:new InputFile(bytes,t.format==='m4a'?'track.m4a':'track.mp3',{type:t.format==='m4a'?'audio/mp4':'audio/mpeg'}),title:t.title.slice(0,64),performer:t.artist.slice(0,64)});
  }catch(e){await api.sendMessage({chat_id,text:'SoundCloud test failed: '+String(e.message||e).slice(0,300)});}
  return;
 }
 const source=await inspectSource(input);
 await api.sendMessage({chat_id,text:source||'Send a track URL. YouTube download and conversion are not yet implemented. /probe checks runtime.'});
}
