import { fetch } from 'sdk';
import { parseUrl } from '../../lib/url.js';

const LIMIT=30*1024*1024;
function mediaUrl(value,base,domains) {
  const u=parseUrl(value,base);
  if(u.protocol!=='https:' || !domains.some(domain=>u.hostname===domain||u.hostname.endsWith('.'+domain)) || u.username || u.password) throw new Error('Unexpected HLS media host: '+u.hostname);
  return u.toString();
}
export async function downloadHls(url, domains=['sndcdn.com','soundcloud.cloud']) {
  let total=0;
  const parts=[];
  async function getBytes(link,range) {
    const headers=range?{Range:'bytes='+range.start+'-'+range.end}:{};
    const r=await fetch(link,{headers});
    if(!r.ok) throw new Error('HLS segment HTTP '+r.status);
    if(range && r.status!==206) throw new Error('HLS byte range not supported by server');
    for await(const p of r.body){total+=p.length;if(total>LIMIT)throw new Error('Audio too large');parts.push(p);}
  }
  let current=mediaUrl(url,undefined,domains), init=false, count=0;
  for(let depth=0;depth<4;depth++){
    const r=await fetch(current); if(!r.ok) throw new Error('HLS playlist HTTP '+r.status);
    const lines=(await r.text()).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    if(lines[0]!=='#EXTM3U')throw new Error('Invalid HLS playlist');
    if(lines.some(x=>x.startsWith('#EXT-X-STREAM-INF:'))){
      const idx=lines.findIndex(x=>x.startsWith('#EXT-X-STREAM-INF:'));
      const next=lines.slice(idx+1).find(x=>!x.startsWith('#'));
      if(!next)throw new Error('Missing HLS variant');
      current=mediaUrl(next,current,domains);continue;
    }
    if(!lines.includes('#EXT-X-ENDLIST'))throw new Error('Live HLS not supported');
    if(lines.some(x=>x.startsWith('#EXT-X-KEY:')&&!/METHOD=NONE(?:,|$)/.test(x)))throw new Error('Encrypted HLS not supported');
    const map=lines.find(x=>x.startsWith('#EXT-X-MAP:'));
    if(!map)throw new Error('HLS MPEG-TS or raw AAC not supported yet; fragmented MP4 required');
    if(map.includes('BYTERANGE='))throw new Error('HLS init byte range not supported');
    const match=map.match(/URI="([^"]+)"/);if(!match)throw new Error('Missing HLS init URI');
    await getBytes(mediaUrl(match[1],current,domains));init=true;
    let range=null, previousEnd=-1, previousUrl='';
    for(const line of lines){
      if(line.startsWith('#EXT-X-BYTERANGE:')){
        const m=line.match(/^#EXT-X-BYTERANGE:(\d+)(?:@(\d+))?$/);
        if(!m)throw new Error('Invalid HLS byte range');
        range={length:Number(m[1]),offset:m[2]===undefined?null:Number(m[2])};
      }else if(!line.startsWith('#')){
        const link=mediaUrl(line,current,domains);
        let span;
        if(range){
          const start=range.offset??(previousUrl===link?previousEnd+1:-1);
          if(start<0||!Number.isSafeInteger(start)||!Number.isSafeInteger(range.length)||range.length<=0)throw new Error('Invalid HLS byte range');
          span={start,end:start+range.length-1};previousEnd=span.end;previousUrl=link;range=null;
        }else{previousEnd=-1;previousUrl='';}
        await getBytes(link,span);count++;
      }
    }
    if(!init||!count)throw new Error('Empty HLS playlist');
    const bytes=new Uint8Array(total);let offset=0;
    for(const p of parts){bytes.set(p,offset);offset+=p.length;}
    return bytes;
  }
  throw new Error('Too many HLS playlist redirects');
}
