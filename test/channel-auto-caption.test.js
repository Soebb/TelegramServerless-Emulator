import test from 'node:test';
import assert from 'node:assert/strict';
import { invoke } from '../src/runtime.js';
import { storage } from '../src/storage.js';
test('channel caption commands and post', async()=>{
 const s=storage(), calls=[];
 const api={async getChatMember(){return {status:'administrator'}},async sendMessage(p){calls.push(p)},async editMessageCaption(p){calls.push(p)}};
 const opts={api:{api,kv:s.kv}};
 const msg={chat:{id:42,type:'private'},from:{id:42},text:'/set_cap -1001234567890 {filename} {duration}'};
 try {
 await invoke('tgcloud','channel_auto_caption/handlers/message',msg,opts);
 await invoke('tgcloud','channel_auto_caption/handlers/message',{...msg,text:'/set_btn -1001234567890 Visit | https://example.com'},opts);
 await invoke('tgcloud','channel_auto_caption/handlers/channel_post',{chat:{id:-1001234567890,type:'channel'},message_id:7,video:{file_name:'test.mp4',duration:65}},opts);
 assert.equal(calls.at(-1).caption,'test.mp4 0:01:05');
 assert.equal(calls.at(-1).reply_markup.inline_keyboard[0][0].text,'Visit');
 api.getChatMember=async()=>({status:'member'});
 await invoke('tgcloud','channel_auto_caption/handlers/message',{...msg,text:'/rmv_cap -1001234567890'},opts);
 assert.match(calls.at(-1).text,/administrators/);
 } finally {s.close()}
});
