import fs from 'node:fs/promises';
import { invoke } from './runtime.js';
import { storage } from './storage.js';
import * as query from './query.js';
import { withFloodWait } from './retry.js';
import { createFetch, InputFile, FormData } from './http.js';
import { botApi, BotApiError } from './bot-api.js';
import { taskQueue, TaskError } from './tasks.js';
import { KvError, CacheError } from './storage.js';
import { scheduler } from './schedules.js';
import { worker } from './worker.js';
const [name = 'handlers/message', json = '{}'] = process.argv.slice(2);
await fs.mkdir('.tgcloud', { recursive: true });
const s = storage('.tgcloud/emulator.sqlite');
const api = botApi({ token: process.env.BOT_TOKEN });
const fetch = createFetch();
const localConfig=JSON.parse(await fs.readFile('tgcloud.json','utf8').catch(e=>{ if(e.code==='ENOENT') return '{}'; throw e; }));
const tasks = taskQueue(s.db, 'tgcloud', () => Date.now(), '', localConfig.localLimits ?? {});
const sdk = { KvError, CacheError, withFloodWait, api, fetch, InputFile, FormData, BotApiError, db: query.queryDb(s.db), kv: s.kv, cache: s.cache, tasks, TaskError };
const modules = { 'sdk/db': Object.fromEntries(Object.entries(query).filter(([k]) => !['queryDb','migrate'].includes(k))), 'sdk/api': { api, BotApiError }, 'sdk/fetch': { fetch, InputFile, FormData }, 'sdk/retry': { withFloodWait }, 'sdk/tasks': { tasks, TaskError } };
const movieTasks = taskQueue(s.db, 'tgcloud', () => Date.now(), 'movie_search', localConfig.localLimits ?? {});
const run = (entry, payload, ctx={}) => invoke('tgcloud',entry,payload,{api:entry.startsWith('movie_search/') ? {...sdk,tasks:movieTasks} : sdk,modules,ctx,update:entry.includes('handlers/') ? { [entry.split('/').at(-1)]:payload } : {}});
try {
  if (name === 'migrate' || name === 'migrate:movie') {
    const schema = await invoke('tgcloud',name === 'migrate:movie' ? 'movie_search/schema' : 'schema',{}, {api:sdk,modules});
    for (const t of Object.values(schema)) if (t?._cols && t?._name) query.migrate(s.db,t);
    console.log('Created missing tables and indexes; existing tables are not altered.');
  } else if (name === 'worker' || name === 'worker:once') {
    const config=localConfig;
    const schedules=scheduler(s.db,config);
    const drain=async()=>[...await tasks.drain(run),...await movieTasks.drain(run)];
    if(name==='worker:once') console.log(JSON.stringify({tasks:await drain(),schedules:await schedules.tick(run)}));
    else await worker({drain,schedules,run});
  } else if (name === 'tasks:drain') console.log(JSON.stringify(await tasks.drain(run)));
  else {
    const result = await run(name, JSON.parse(json));
    if (result !== undefined) console.log(JSON.stringify(result));
  }
} finally { s.close(); }
