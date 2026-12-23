import fs from 'node:fs/promises';
import { invoke } from './runtime.js';
import { storage } from './storage.js';
import * as query from './query.js';
import { taskQueue, TaskError } from './tasks.js';
const [name = 'handlers/message', json = '{}'] = process.argv.slice(2);
await fs.mkdir('.tgcloud', { recursive: true });
const s = storage('.tgcloud/emulator.sqlite');
const api = new Proxy({}, { get: (_, method) => async (params) => {
  console.log(JSON.stringify({ method, params }));
  return { message_id: 1, chat: { id: params?.chat_id } };
}});
const tasks = taskQueue(s.db, 'tgcloud');
const sdk = { api, db: query.queryDb(s.db), kv: s.kv, cache: s.cache, tasks, TaskError };
const modules = { 'sdk/db': Object.fromEntries(Object.entries(query).filter(([k]) => !['queryDb','migrate'].includes(k))), 'sdk/api': { api }, 'sdk/tasks': { tasks, TaskError } };
const run = (entry, payload, ctx={}) => invoke('tgcloud',entry,payload,{api:sdk,modules,ctx,update:entry.startsWith('handlers/') ? { [entry.split('/')[1]]:payload } : {}});
try {
  if (name === 'migrate') {
    const schema = await invoke('tgcloud','schema',{}, {api:sdk,modules});
    for (const t of Object.values(schema)) if (t?._cols && t?._name) query.migrate(s.db,t);
    console.log('Created missing tables and indexes; existing tables are not altered.');
  } else if (name === 'tasks:drain') console.log(JSON.stringify(await tasks.drain(run)));
  else {
    const result = await run(name, JSON.parse(json));
    if (result !== undefined) console.log(JSON.stringify(result));
  }
} finally { s.close(); }
