import { fetch } from 'sdk';
import { downloadHls } from './hls.js';
import { parseUrl } from '../../lib/url.js';
export async function soundcloudTrack(url) {
  const input=parseUrl(url);
  if(input.protocol!=='https:' || !['on.soundcloud.com','soundcloud.com','www.soundcloud.com'].includes(input.hostname)) throw new Error('Invalid SoundCloud URL');
  if(input.hostname==='on.soundcloud.com') {
    const redirect=await fetch(input.toString());
    if(!redirect.ok) throw new Error('Short link HTTP '+redirect.status);
    const resolved=parseUrl(redirect.url);
    if(resolved.protocol!=='https:' || !['soundcloud.com','www.soundcloud.com'].includes(resolved.hostname)) throw new Error('Unexpected short link destination');
    url=resolved.toString();
  }
  const page=await fetch('https://soundcloud.com/');
  if(!page.ok) throw new Error('SoundCloud page unavailable');
  const html=await page.text();
  const scripts=[...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[a-zA-Z0-9._-]+\.js/g)];
  let id;
  for(const m of scripts.reverse().slice(0,12)){
    const r=await fetch(m[0]); if(!r.ok) continue;
    const match=(await r.text()).match(/client_id\s*[:=]\s*["']([a-zA-Z0-9]{32})["']/);
    if(match){id=match[1];break;}
  }
  if(!id) throw new Error('Public client ID not found');
  const q='client_id='+encodeURIComponent(id);
  const r=await fetch('https://api-v2.soundcloud.com/resolve?url='+encodeURIComponent(url)+'&'+q);
  if(!r.ok) throw new Error('Resolve HTTP '+r.status);
  const t=await r.json();
  if(t.kind!=='track') throw new Error('Not a track');
  const streams=t.media?.transcodings||[];
  const s=streams.find(x=>x.format?.protocol==='progressive'&&x.format?.mime_type==='audio/mpeg') || streams.find(x=>x.format?.protocol==='hls'&&x.format?.mime_type?.startsWith('audio/mp4')) || streams.find(x=>x.format?.protocol==='hls');
  if(!s) {
    const formats=streams.map(x=>`${x.format?.protocol||'unknown'}:${x.format?.mime_type||'unknown'}`);
    throw new Error('No supported stream; available formats: '+(formats.join(', ')||'none'));
  }
  const u=parseUrl(s.url);
  if(u.protocol!=='https:'||u.hostname!=='api-v2.soundcloud.com') throw new Error('Unexpected endpoint');
  u.searchParams.set('client_id',id);
  const sr=await fetch(u.toString()); if(!sr.ok) throw new Error('Stream HTTP '+sr.status);
  const m=parseUrl((await sr.json()).url);
  if(m.protocol!=='https:'||!['sndcdn.com','soundcloud.cloud'].some(domain=>m.hostname===domain||m.hostname.endsWith('.'+domain))) throw new Error('Unexpected media host: '+m.hostname);
  if(s.format?.protocol==='hls') {
    const bytes=await downloadHls(m.toString());
    return {bytes,format:'m4a',title:String(t.title||'Track'),artist:String(t.user?.username||'Unknown'),artwork:t.artwork_url};
  }
  const a=await fetch(m.toString()); if(!a.ok) throw new Error('Audio HTTP '+a.status);
  let n=0; const parts=[];
  for await(const p of a.body){n+=p.length;if(n>30*1024*1024)throw new Error('Audio too large');parts.push(p);}
  const bytes=new Uint8Array(n);let i=0;for(const p of parts){bytes.set(p,i);i+=p.length;}
  return {bytes,format:'mp3',title:String(t.title||'Track'),artist:String(t.user?.username||'Unknown'),artwork:t.artwork_url};
}
