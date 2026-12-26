import { api, db } from 'sdk';
// Demo: index file IDs and captions; no Telegram channel history access.
export default async function (input) {
  const { chat_id, file_id, caption = '', query } = input;
  await db.run({text:'CREATE TABLE IF NOT EXISTS demo_files (file_id TEXT PRIMARY KEY, caption TEXT NOT NULL)',params:[]});
  if (file_id) {
    await db.run({text:'INSERT OR REPLACE INTO demo_files(file_id,caption) VALUES (?,?)',params:[file_id,caption]});
    return { indexed: file_id };
  }
  if (typeof query !== 'string' || !query.trim()) return { matches: [] };
  const rows = await db.all({text:'SELECT file_id,caption FROM demo_files WHERE instr(lower(caption),lower(?)) > 0 LIMIT 20',params:[query]});
  for (const row of rows) await api.sendAudio({chat_id,audio:row.file_id,caption:row.caption});
  return { matches: rows };
}
