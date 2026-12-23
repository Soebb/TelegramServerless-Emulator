import { fetch } from 'sdk';
const LIMIT=30*1000*1000, ID=/^[\w-]{11}$/;
export function youtubeVideoId(input){
 let u;try{u=new URL(input)}catch{throw Error('Invalid YouTube URL')}
 if(u.protocol!=='https:')throw Error('YouTube links must use HTTPS');
 const h=u.hostname.toLowerCase();let id='';
 if(h==='youtu.be')id=u.pathname.split('/').filter(Boolean)[0]||'';
 else if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'].includes(h)){
  if(u.pathname==='/watch')id=u.searchParams.get('v')||'';
  else id=u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})(?:\/|$)/)?.[1]||'';
 }else throw Error('Unsupported YouTube host');
 if(!ID.test(id))throw Error('Could not find a valid YouTube video ID');return id;
}
function config(html,key){const m=html.match(new RegExp('"'+key+'"\\s*:\\s*"([^"]+)"'));return m?.[1]||''}
async function player(id,key,client,version){
 const c=client==='ANDROID'?{clientName:'ANDROID',clientVersion:'20.10.38',androidSdkVersion:30,hl:'en',gl:'US'}:{clientName:'WEB',clientVersion:version||'2.20261223.01.00',hl:'en',gl:'US'};
 const r=await fetch('https://www.youtube.com/youtubei/v1/player?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://www.youtube.com'},body:JSON.stringify({videoId:id,context:{client:c}})});
 if(!r.ok)throw Error('YouTube player API HTTP '+r.status);return r.json();
}
function formats(p){return [...(p.streamingData?.adaptiveFormats||[]),...(p.streamingData?.formats||[])].filter(f=>typeof f.url==='string'&&/^audio\/mp4(?:;|$)/i.test(f.mimeType||'')&&Number(f.bitrate)>0).sort((a,b)=>b.bitrate-a.bitrate)}
async function collect(r){
 const declared=Number(r.headers.get('content-length')||0);if(declared>LIMIT)throw Error('Audio exceeds Telegram Serverless 30 MB response limit');
 let n=0,parts=[];for await(const p of r.body){n+=p.length;if(n>LIMIT)throw Error('Audio exceeds Telegram Serverless 30 MiB response limit');parts.push(p)}
 const out=new Uint8Array(n);let o=0;for(const p of parts){out.set(p,o);o+=p.length}return out;
}
export async function youtubeTrack(input){
 const id=youtubeVideoId(input),w=await fetch('https://www.youtube.com/watch?v='+id);
 if(!w.ok)throw Error('YouTube watch page HTTP '+w.status);
 const html=await w.text(),key=config(html,'INNERTUBE_API_KEY'),version=config(html,'INNERTUBE_CLIENT_VERSION');
 if(!key)throw Error('Could not find YouTube InnerTube API key');
 let selected,last;
 for(const c of ['ANDROID','WEB']){try{const p=await player(id,key,c,version);if(p.playabilityStatus?.status==='OK'&&formats(p).length){selected=p;break}last=p.playabilityStatus?.reason||p.playabilityStatus?.status||'No direct audio formats'}catch(e){last=e.message}}
 if(!selected)throw Error('YouTube did not provide a directly downloadable AAC stream. '+String(last||'').slice(0,180));
 const title=String(selected.videoDetails?.title||'YouTube audio'),artist=String(selected.videoDetails?.author||'Unknown');let streamError;
 for(const f of formats(selected)){try{
  const u=new URL(f.url);if(u.protocol!=='https:'||!(u.hostname==='googlevideo.com'||u.hostname.endsWith('.googlevideo.com')))throw Error('Unexpected YouTube media host');
  const r=await fetch(u.toString());if(!r.ok)throw Error('Audio stream HTTP '+r.status);
  const type=r.headers.get('content-type')||'';if(!/^audio\/mp4(?:;|$)/i.test(type)&&!/^application\/octet-stream/i.test(type))throw Error('Unexpected audio content type: '+type);
  const bytes=await collect(r);if(!bytes.length)throw Error('YouTube returned an empty audio stream');
  return{id,bytes,title,artist,format:'m4a'};
 }catch(e){streamError=e}}
 throw Error('Unable to download a supported YouTube AAC stream: '+String(streamError?.message||'unknown error').slice(0,180));
}
