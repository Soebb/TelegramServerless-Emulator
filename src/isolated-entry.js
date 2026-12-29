import { parentPort, workerData } from 'node:worker_threads';
import { invoke } from './runtime.js';
import { InputFile, FormData } from './http.js';
import { pack, unpack, errorData, restoreError } from './worker-wire.js';
const pending = new Map();
let sequence = 0;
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
  const {root,name,payload,update,ctx,bridgeApi} = workerData;
  const sdk = bridgeApi ? {api, InputFile, FormData} : {};
  const modules = bridgeApi ? {'sdk/api':{api}, 'sdk/fetch':{InputFile,FormData}} : {};
  const result = await invoke(root,name,payload,{update,ctx,api:sdk,modules});
  parentPort.postMessage({kind:'result',ok:true,result:pack(result)});
} catch (error) {
  parentPort.postMessage({kind:'result',ok:false,error:errorData(error)});
}
