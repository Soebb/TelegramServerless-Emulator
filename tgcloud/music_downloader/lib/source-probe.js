import { fetch } from 'sdk';
export async function inspectSource(input) {
 const match=input.match(/^https?:\/\/(?:www\.|m\.)?(youtube\.com|youtu\.be|soundcloud\.com|on\.soundcloud\.com)\/[^\s]+$/i);
 if(!match)return null;
 const host=match[1].toLowerCase(),youtube=host==='youtube.com'||host==='youtu.be';
 const endpoint=youtube?'https://www.youtube.com/oembed':'https://soundcloud.com/oembed',label=youtube?'YouTube':'SoundCloud';
 try{
  const res=await fetch(endpoint+'?format=json&url='+encodeURIComponent(input));
  if(!res.ok)return label+' metadata unavailable (HTTP '+res.status+'). The link may be private, unavailable or unsupported.';
  const data=await res.json();
  return label+' metadata test succeeded.\nTitle: '+String(data.title||'Unknown').slice(0,300)+'\nAuthor: '+String(data.author_name||'Unknown').slice(0,200)+'\nAudio download is implemented; this URL may use an unsupported format or link type.';
 }catch{return label+' metadata request failed in the emulator runtime.'}
}
