import { api } from 'sdk';
import { get } from '../lib/settings.js';
import { button } from './message.js';
export function makeCaption(template, media) {
  const filename=media.file_name || '';
  const dot=filename.lastIndexOf('.');
  const values={filename,ext:dot>=0?filename.slice(dot):'',mime_type:media.mime_type||'',width:media.width||'',height:media.height||'',duration:duration(media.duration),artist:media.performer||'',title:media.title||''};
  return template.replace(/\{(filename|ext|mime_type|width|height|duration|artist|title)\}/g,(_,k)=>String(values[k]));
}
function duration(n) {
  n=Math.max(0,Math.floor(n||0)); const days=Math.floor(n/86400); n%=86400;
  return (days?days+' days, ':'')+Math.floor(n/3600)+':'+String(Math.floor(n%3600/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
}
export default async function(message) {
  if(message.chat?.type!=='channel') return;
  // Telegram supplies photo sizes as an array, not a single media object.
  const photo=message.photo?.length ? message.photo.reduce((best,p)=>p.width*p.height>best.width*best.height?p:best) : null;
  const media=message.video||message.document||message.audio||photo;
  if(!media) return;
  const settings=await get(message.chat.id);
  if(!settings.caption && !settings.button) return;
  const params={chat_id:message.chat.id,message_id:message.message_id};
  // Preserve existing caption when only a button is configured.
  if(settings.caption) { params.caption=makeCaption(settings.caption,media); params.parse_mode='Markdown'; }
  else { params.caption=message.caption||''; if(message.caption_entities) params.caption_entities=message.caption_entities; }
  if(settings.button) params.reply_markup=button(settings.button);
  await api.editMessageCaption(params);
}
