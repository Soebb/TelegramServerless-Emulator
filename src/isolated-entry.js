import { threadCpuSource, cpuTicks } from './thread-cpu.js';
import { parentPort, workerData } from 'node:worker_threads';
import { invoke } from './runtime.js';
import * as query from './query.js';
import { KvError, CacheError } from './storage.js';
import { TaskError } from './tasks.js';
import { BotApiError } from './bot-api.js';
import { withFloodWait } from './retry.js';
import { EndpointError } from './sdk-errors.js';
import { InputFile, FormData } from './http.js';
import { pack, unpack, errorData, restoreError } from './worker-wire.js';
const pending = new Map();
let sequence = 0;
// Cooperative sampling: blocked event loops cannot report memory until they yield.
let memoryTimer;
function reportMemory() {
  parentPort.postMessage({kind:'memory', external:process.memoryUsage().external});
}
parentPort.on('message', message => {
  if (message.kind !== 'reply') return;
  const p = pending.get(message.id);
  if (!p) return;
  pending.delete(message.id);
  if (message.ok) p.resolve(unpack(message.value)); else p.reject(restoreError(message.error));
});
function call(method, args) {
  return new Promise((resolve,reject) => {
    const id = ++sequence;
    pending.set(id,{resolve,reject});
    try { parentPort.postMessage({kind:'call', id, method, args:pack(args)}); }
    catch (e) { pending.delete(id); reject(e); }
  });
}
const api = new Proxy({}, {get(target,key) {
  if (typeof key !== 'string' || key === 'then') return undefined;
  return (...args)=>call(key,args);
}});
try {
  const {root,name,payload,update,ctx,bridgeApi,trackCpu,externalBytes} = workerData;
  if (externalBytes) { reportMemory(); memoryTimer=setInterval(reportMemory,20); }
  if (trackCpu) { const file=threadCpuSource(); parentPort.postMessage({kind:'cpu',file,baseline:cpuTicks(file)}); }
  const remote = (service, names) => Object.fromEntries(names.map(name=>[name,(...args)=>call('$'+service+'.'+name,args)]));
  const raw = remote('db',['all','get','values','run']);
  const db = query.queryDb(null,raw);
  const kv = remote('kv',['get','getMany','set','add','replace','delete','compareAndSwap','incr','decr','list','entries']);
  const cache = remote('cache',['get','getMany','set','add','replace','delete','compareAndSwap','incr','decr']);
  const tasks = remote('tasks',['enqueue']);
  const fetch = async (url,options={}) => {
    const r=await call('$fetch',[url,options]);
    let used=false;
    const chunks=async function*(){
      if(used) throw Error('Body already consumed');
      used=true; let done=false;
      try {
        for (;;) { const part=await call('$fetch.next',[r.streamId]); if(part.done){done=true;break;} yield part.value; }
      } finally { if(!done) await call('$fetch.close',[r.streamId]).catch(()=>{}); }
    };
    const body={ [Symbol.asyncIterator]:chunks, async bytes(){
      const parts=[]; let size=0;
      for await(const part of chunks()){parts.push(part);size+=part.length;}
      const out=new Uint8Array(size);let offset=0;
      for(const part of parts){out.set(part,offset);offset+=part.length;} return out;
    }};
    const text=async()=>new TextDecoder().decode(await body.bytes());
    return {...r,headers:new Headers(r.headers),body,text,json:async()=>JSON.parse(await text())};
  };
  fetch.body={json:v=>({kind:'json',data:JSON.stringify(v),type:'application/json'}),form:v=>({kind:'form',data:new URLSearchParams(v).toString(),type:'application/x-www-form-urlencoded'}),text:v=>({kind:'text',data:String(v),type:'text/plain'})};
  const sdk = bridgeApi ? {api, InputFile, FormData, fetch, db, kv, cache, tasks, KvError, CacheError, TaskError, EndpointError, BotApiError, withFloodWait} : {};
  const modules = bridgeApi ? {'sdk/api':{api,BotApiError}, 'sdk/retry':{withFloodWait}, 'sdk/fetch':{fetch,InputFile,FormData}, 'sdk/db':Object.fromEntries(Object.entries(query).filter(([k])=>!['queryDb','migrate'].includes(k))), 'sdk/tasks':{tasks,TaskError}} : {};
  const result = await invoke(root,name,payload,{update,ctx,api:sdk,modules});
  if (externalBytes) reportMemory();
  clearInterval(memoryTimer);
  parentPort.postMessage({kind:'result',ok:true,result:pack(result)});
} catch (error) {
  clearInterval(memoryTimer);
  parentPort.postMessage({kind:'result',ok:false,error:errorData(error)});
}
