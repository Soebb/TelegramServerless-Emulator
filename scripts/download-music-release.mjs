import { invoke } from '../src/runtime.js';
import { InputFile, createFetch } from '../src/http.js';
import { writeFile, mkdir } from 'node:fs/promises';
const url = process.env.TRACK_URL;
if (!url || !/^https:\/\/(?:www\.|on\.)?soundcloud\.com\//i.test(url)) throw Error('A public HTTPS SoundCloud track URL is required');
let audio, error;
const api = {
  async sendAudio(p) { if (audio) throw Error('Multiple audio files'); audio = p.audio; return {message_id:1}; },
  async sendMessage(p) { error = p.text; return {message_id:1}; }
};
await invoke('tgcloud','music_downloader/handlers/message',{chat:{id:1},text:url},{api:{api,InputFile,fetch:createFetch()}});
if (!(audio instanceof InputFile) || !audio.bytes.length) throw Error(error || 'No audio returned');
await mkdir('release-output',{recursive:true});
const filename=audio.filename==='track.m4a'?'track.m4a':'track.mp3';
await writeFile('release-output/'+filename,audio.bytes);
console.log('Prepared '+filename+':',audio.bytes.length,'bytes');
