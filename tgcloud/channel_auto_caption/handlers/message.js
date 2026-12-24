import { api } from 'sdk';
import { get, set, channelId } from '../lib/settings.js';
const usage = 'Use /set_cap -1001234567890 Caption, /set_btn -1001234567890 Button name | https://example.com, /rmv_cap -1001234567890 or /rmv_btn -1001234567890.';
function button(value) {
  const pos=value.indexOf(' | ');
  if(pos<1) return null;
  const text=value.slice(0,pos).trim(), url=value.slice(pos+3).trim();
  try { const u=new URL(url); if(!text || !['https:','http:','tg:'].includes(u.protocol)) return null; } catch { return null; }
  return {inline_keyboard:[[{text,url}]]};
}
export default async function(message) {
  if(message.chat?.type !== 'private' || !message.from?.id || !message.text) return;
  const chat_id=message.chat.id;
  const reply= text => api.sendMessage({chat_id,text});
  const match=message.text.trim().match(/^(\/\w+)(?:@\w+)?(?:\s+(\S+))?(?:\s+([\s\S]+))?$/);
  if(!match) return;
  const [,raw,idText,value]=match, cmd=raw.toLowerCase();
  if(cmd==='/start') return reply(usage+'\nAdd the bot as a channel administrator with edit permission.');
  if(!['/set_cap','/set_btn','/rmv_cap','/rmv_btn'].includes(cmd)) return;
  const id=channelId(idText), field=cmd.endsWith('cap')?'caption':'button', removing=cmd.startsWith('/rmv');
  if(!id || (removing ? value !== undefined : !value)) return reply(usage);
  if(!removing && field==='button' && !button(value)) return reply('Use: Button name | https://example.com');
  let member;
  try { member=await api.getChatMember({chat_id:id,user_id:message.from.id}); }
  catch { return reply('Cannot verify channel access. Make the bot an administrator first.'); }
  if(!['creator','administrator'].includes(member.status)) return reply('Only channel administrators can change settings.');
  const current=await get(id);
  if(removing && !current[field]) return reply('Not set yet.');
  if(!removing && current[field]) return reply('Already set. Remove it first.');
  await set(id,field,removing?null:value);
  return reply(removing?'Removed successfully.':'Saved successfully.');
}
export { button };
