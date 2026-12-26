import { api, db, InputFile } from 'sdk';
// Demo: bytes supplied by a test fixture; no real tag editing.
export default async function (input) {
  const { chat_id, file_id, title, bytes } = input;
  if (!file_id || !Array.isArray(bytes)) throw new Error('file_id and bytes required');
  await db.run({text:'CREATE TABLE IF NOT EXISTS demo_tracks (file_id TEXT PRIMARY KEY, title TEXT NOT NULL)',params:[]});
  await db.run({text:'INSERT OR REPLACE INTO demo_tracks(file_id,title) VALUES (?,?)',params:[file_id,title || 'Untitled']});
  return api.sendAudio({chat_id,audio:new InputFile(Uint8Array.from(bytes),'track.mp3',{type:'audio/mpeg'}),title:title || 'Untitled'});
}
