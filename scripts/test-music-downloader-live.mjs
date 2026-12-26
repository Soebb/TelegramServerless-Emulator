import { invoke } from '../src/runtime.js';
const url=process.env.TRACK_URL;
if (!url) throw Error('TRACK_URL required');
let reply='';
const api={async sendMessage(p){reply=p.text;}};
await invoke('tgcloud','music_downloader/handlers/message',{chat:{id:1},text:url},{api:{api,fetch:globalThis.fetch}});
console.log(reply);
if (!reply.includes('metadata test succeeded')) process.exitCode=1;
