import fs from 'node:fs/promises';
import { invoke } from './runtime.js';
import { invokeIsolated } from './isolated-runtime.js';
import { concurrencyGate, limitApi } from './capacity.js';
import { storage } from './storage.js';
import * as query from './query.js';
import { withFloodWait } from './retry.js';
import { createFetch, InputFile, FormData } from './http.js';
import { botApi, BotApiError } from './bot-api.js';
import { taskQueue, TaskError } from './tasks.js';
import { KvError, CacheError } from './storage.js';
import { scheduler } from './schedules.js';
import { worker } from './worker.js';
import { planMigrations, applyMigrations } from './migrations.js';
import { EndpointError } from './sdk-errors.js';
import { createInterface } from 'node:readline/promises';
const [name = 'handlers/message', json = '{}'] = process.argv.slice(2);
await fs.mkdir('.tgcloud', { recursive: true });
const localConfig=JSON.parse(await fs.readFile('tgcloud.json','utf8').catch(e=>{ if(e.code==='ENOENT') return '{}'; throw e; }));
const s = storage('.tgcloud/emulator.sqlite', () => Date.now(), localConfig.storageLimits ?? {});
const rawApi = botApi({ token: process.env.BOT_TOKEN });
const fetch = createFetch();
const limits = localConfig.runtimeLimits ?? {};
if (limits.enabled) {
  const pageSize = Number(s.db.prepare('PRAGMA page_size').get().page_size);
  const bytes = limits.sqliteBytes ?? 500 * 1024 * 1024;
  if (!Number.isSafeInteger(bytes) || bytes < pageSize) throw Error('Invalid runtimeLimits.sqliteBytes');
  s.db.exec('PRAGMA max_page_count=' + Math.floor(bytes / pageSize));
}
const cpuTimeoutMs = limits.enabled ? (limits.cpuTimeoutMs ?? 3000) : 0;
if (limits.enabled && (!Number.isSafeInteger(cpuTimeoutMs) || cpuTimeoutMs < 1)) throw Error('Invalid runtimeLimits.cpuTimeoutMs');
const api = limits.enabled ? limitApi(rawApi, concurrencyGate(limits.concurrentApiRequests ?? 8)) : rawApi;
const invocationGate = limits.enabled ? concurrencyGate(limits.concurrentInvocations ?? 8) : null;
const tasks = taskQueue(s.db, 'tgcloud', () => Date.now(), '', localConfig.localLimits ?? {});
const sdk = { EndpointError, KvError, CacheError, withFloodWait, api, fetch, InputFile, FormData, BotApiError, db: query.queryDb(s.db), kv: s.kv, cache: s.cache, tasks, TaskError };
const modules = { 'sdk/db': Object.fromEntries(Object.entries(query).filter(([k]) => !['queryDb','migrate'].includes(k))), 'sdk/api': { api, BotApiError }, 'sdk/fetch': { fetch, InputFile, FormData }, 'sdk/retry': { withFloodWait }, 'sdk/tasks': { tasks, TaskError } };
const movieTasks = taskQueue(s.db, 'tgcloud', () => Date.now(), 'movie_search', localConfig.localLimits ?? {});
const run = (entry, payload, ctx={}) => {
  const execute = () => limits.enabled && limits.standaloneWorker === true
    ? invokeIsolated('tgcloud', entry, payload, {
        api, cpuTimeoutMs, sdk: entry.startsWith('movie_search/') ? {...sdk,tasks:movieTasks} : sdk, heapMb: limits.workerHeapMb ?? 128,
        wallTimeoutMs: limits.workerWallTimeoutMs ?? 30000, externalBytes: limits.workerExternalBytes ?? 0,
        ctx, update: entry.includes('handlers/') ? { [entry.split('/').at(-1)]:payload } : {}
      })
    : invoke('tgcloud',entry,payload,{cpuTimeoutMs,api:entry.startsWith('movie_search/') ? {...sdk,tasks:movieTasks} : sdk,modules,ctx,update:entry.includes('handlers/') ? { [entry.split('/').at(-1)]:payload } : {}});
  return invocationGate ? invocationGate.run(execute) : execute();
};
try {
  if (name === 'migrate' || name === 'migrate:movie') {
    const schema = await invoke('tgcloud',name === 'migrate:movie' ? 'movie_search/schema' : 'schema',{}, {api:sdk,modules});
    const flags=process.argv.slice(3);
    const allowed=['--dry-run','--safe','--yes','--local'];
    if(flags.some(f=>!allowed.includes(f))) throw Error('Unknown migration option');
    const changes=planMigrations(s.db,schema);
    console.log(JSON.stringify({changes},null,2));
    if(flags.includes('--dry-run')) console.log('Dry run: no changes applied.');
    else {
      const mode=flags.includes('--yes')?'yes':flags.includes('--safe')?'safe':'interactive';
      if(mode==='interactive' && !process.stdin.isTTY) throw Error('Use --dry-run, --safe or --yes in non-interactive mode');
      // Collect individual confirmations before applying any changes.
      const approved=new Set();
      if(mode==='interactive') {
        const rl=createInterface({input:process.stdin,output:process.stdout});
        try {
          const safe=changes.filter(c=>c.status==='safe');
          if(safe.length && /^y(es)?$/i.test((await rl.question('Apply all safe changes? [y/N] ')).trim())) safe.forEach(c=>approved.add(c));
          for(const c of changes.filter(c=>c.status==='warning'))
            if(/^y(es)?$/i.test((await rl.question('Apply warning '+c.object+'? [y/N] ')).trim())) approved.add(c);
        } finally {rl.close();}
      }
      console.log(JSON.stringify(applyMigrations(s.db,changes,{mode,confirm:cs=>cs.every(c=>approved.has(c))}),null,2));
    }
  } else if (name === 'worker' || name === 'worker:once') {
    const config=localConfig;
    const schedules=scheduler(s.db,config);
    const drain=async()=>[...await tasks.drain(run),...await movieTasks.drain(run)];
    if(name==='worker:once') console.log(JSON.stringify({tasks:await drain(),schedules:await schedules.tick(run)}));
    else {
      const controller=new AbortController();
      const stop=()=>controller.abort();
      process.once('SIGINT',stop); process.once('SIGTERM',stop);
      try { await worker({drain,schedules,run,signal:controller.signal}); }
      finally {process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);}
    }
  } else if (name === 'tasks:drain') console.log(JSON.stringify(await tasks.drain(run)));
  else {
    const result = await run(name, JSON.parse(json));
    if (result !== undefined) console.log(JSON.stringify(result));
  }
} finally { s.close(); }
