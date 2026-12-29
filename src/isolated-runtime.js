import { execFileSync } from 'node:child_process';
import { cpuTicks } from './thread-cpu.js';
import { Worker } from 'node:worker_threads';
import path from 'node:path';
import { pack, unpack, errorData, restoreError } from './worker-wire.js';

// Experimental: only Bot API calls are bridged. Other host SDK services are not.
export function invokeIsolated(root, name, payload, {
  update = {}, ctx = {}, heapMb = 128, wallTimeoutMs = 3000, api = null, sdk = {}, cpuTimeoutMs = 0, externalBytes = 0
} = {}) {
  for (const [key, value] of Object.entries({ heapMb, wallTimeoutMs })) {
    if (!Number.isSafeInteger(value) || value < 1) throw new RangeError('Invalid ' + key);
  }
  if (!Number.isSafeInteger(externalBytes) || externalBytes < 0) throw new RangeError('Invalid externalBytes');
  if (!Number.isSafeInteger(cpuTimeoutMs) || cpuTimeoutMs < 0) throw new RangeError('Invalid cpuTimeoutMs');
  if (cpuTimeoutMs && process.platform !== 'linux') throw Error('CPU accounting requires Linux procfs');
  const ticksPerSecond = cpuTimeoutMs ? Number(execFileSync('getconf',['CLK_TCK'],{encoding:'utf8'}).trim()) : 0;
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./isolated-entry.js', import.meta.url), {
      workerData: { root: path.resolve(root), name, payload, update, ctx, bridgeApi: !!api || !!sdk.fetch, trackCpu: !!cpuTimeoutMs, externalBytes },
      resourceLimits: { maxOldGenerationSizeMb: heapMb }
    });
    const streams = new Map(); let streamId = 0;
    let settled = false, cpuTimer, cpuSource;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(cpuTimer);
      if (error) reject(error); else resolve(value);
      for (const it of streams.values()) void it.return?.().catch(()=>{});
      streams.clear();
      void worker.terminate();
    };
    const timer = setTimeout(() => {
      const error = new Error('Isolated handler wall timeout exceeded');
      error.code = 'WALL_TIMEOUT';
      finish(error);
    }, wallTimeoutMs);
    worker.on('message', async message => {
      if (settled) return;
      if (message.kind === 'memory') {
        if (externalBytes && message.external > externalBytes) {
          const e=Error('Worker external memory budget exceeded'); e.code='EXTERNAL_MEMORY_LIMIT'; finish(e);
        }
        return;
      }
      if (message.kind === 'cpu') {
        cpuSource=message;
        cpuTimer=setInterval(()=>{
          try {
            const elapsed=(cpuTicks(message.file)-message.baseline)*1000/ticksPerSecond;
            if (elapsed >= cpuTimeoutMs) {
              const e=Error('Worker CPU budget exceeded'); e.code='CPU_TIMEOUT'; finish(e);
            }
          } catch(e) { if (!settled) finish(e); }
        },20);
        return;
      }
      if (message.kind === 'call') {
        try {
          if (message.method === '$fetch') {
            if (!sdk.fetch) throw Error('Fetch unavailable');
            const [url, options] = unpack(message.args);
            const response = await sdk.fetch(url, options);
            const id=++streamId; streams.set(id,response.body[Symbol.asyncIterator]());
            const value = {status:response.status,statusText:response.statusText,ok:response.ok,url:response.url,headers:[...response.headers.entries()],streamId:id};
            if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:true,value:pack(value)});
            return;
          }
          if (message.method === '$fetch.next' || message.method === '$fetch.close') {
            const [id]=unpack(message.args), it=streams.get(id);
            if (!it) throw Error('Unknown response stream');
            let value;
            try {
              if (message.method==='$fetch.close') { await it.return?.(); streams.delete(id); value=null; }
              else { value=await it.next(); if(value.done) streams.delete(id); }
            } catch(e) { streams.delete(id); throw e; }
            if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:true,value:pack(value)});
            return;
          }
          if (message.method.startsWith('$')) {
            const [service, method] = message.method.slice(1).split('.');
            const allowed = {db:['all','get','values','run'],kv:['get','getMany','set','add','replace','delete','compareAndSwap','incr','decr','list','entries'],cache:['get','getMany','set','add','replace','delete','compareAndSwap','incr','decr'],tasks:['enqueue']};
            if (!allowed[service]?.includes(method) || !sdk[service]?.[method]) throw Error('Unsupported SDK method');
            const value = await sdk[service][method](...unpack(message.args));
            if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:true,value:pack(value)});
            return;
          }
          if (!api || typeof message.method !== 'string' || ['then','constructor','__proto__','prototype'].includes(message.method)) throw Error('Unsupported API method');
          const fn = api[message.method];
          if (typeof fn !== 'function') throw Error('Unsupported API method');
          const value = await fn(...unpack(message.args));
          if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:true,value:pack(value)});
        } catch(e) {
          if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:false,error:errorData(e)});
        }
      } else if (message.kind === 'result') {
        if (cpuSource) {
          try {
            if ((cpuTicks(cpuSource.file)-cpuSource.baseline)*1000/ticksPerSecond >= cpuTimeoutMs) {
              const e=Error('Worker CPU budget exceeded'); e.code='CPU_TIMEOUT'; finish(e); return;
            }
          } catch(e) { finish(e); return; }
        }
        if (message.ok) finish(null,unpack(message.result));
        else finish(restoreError(message.error));
      }
    });
    worker.once('error', error => finish(error));
    worker.once('exit', code => {
      if (!settled) finish(new Error('Isolated worker exited before result: ' + code));
    });
  });
}
)) {
            const [service, method] = message.method.slice(1).split('.');
            const allowed = {db:['all','get','values','run'],kv:['get','getMany','set','add','replace','delete','compareAndSwap','incr','decr','list','entries'],cache:['get','getMany','set','add','replace','delete','compareAndSwap','incr','decr'],tasks:['enqueue']};
            if (!allowed[service]?.includes(method) || !sdk[service]?.[method]) throw Error('Unsupported SDK method');
            const value = await sdk[service][method](...unpack(message.args));
            if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:true,value:pack(value)});
            return;
          }
          if (!api || typeof message.method !== 'string' || ['then','constructor','__proto__','prototype'].includes(message.method)) throw Error('Unsupported API method');
          const fn = api[message.method];
          if (typeof fn !== 'function') throw Error('Unsupported API method');
          const value = await fn(...unpack(message.args));
          if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:true,value:pack(value)});
        } catch(e) {
          if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:false,error:errorData(e)});
        }
      } else if (message.kind === 'result') {
        if (cpuSource) {
          try {
            if ((cpuTicks(cpuSource.file)-cpuSource.baseline)*1000/ticksPerSecond >= cpuTimeoutMs) {
              const e=Error('Worker CPU budget exceeded'); e.code='CPU_TIMEOUT'; finish(e); return;
            }
          } catch(e) { finish(e); return; }
        }
        if (message.ok) finish(null,unpack(message.result));
        else finish(restoreError(message.error));
      }
    });
    worker.once('error', error => finish(error));
    worker.once('exit', code => {
      if (!settled) finish(new Error('Isolated worker exited before result: ' + code));
    });
  });
}
)) {
            const [service, method] = message.method.slice(1).split('.');
            const allowed = {db:['all','get','values','run'],kv:['get','getMany','set','add','replace','delete','compareAndSwap','incr','decr','list','entries'],cache:['get','getMany','set','add','replace','delete','compareAndSwap','incr','decr'],tasks:['enqueue']};
            if (!allowed[service]?.includes(method) || !sdk[service]?.[method]) throw Error('Unsupported SDK method');
            const value = await sdk[service][method](...unpack(message.args));
            if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:true,value:pack(value)});
            return;
          }
          if (!api || typeof message.method !== 'string' || ['then','constructor','__proto__','prototype'].includes(message.method)) throw Error('Unsupported API method');
          const fn = api[message.method];
          if (typeof fn !== 'function') throw Error('Unsupported API method');
          const value = await fn(...unpack(message.args));
          if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:true,value:pack(value)});
        } catch(e) {
          if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:false,error:errorData(e)});
        }
      } else if (message.kind === 'result') {
        if (cpuSource) {
          try {
            if ((cpuTicks(cpuSource.file)-cpuSource.baseline)*1000/ticksPerSecond >= cpuTimeoutMs) {
              const e=Error('Worker CPU budget exceeded'); e.code='CPU_TIMEOUT'; finish(e); return;
            }
          } catch(e) { finish(e); return; }
        }
        if (message.ok) finish(null,unpack(message.result));
        else finish(restoreError(message.error));
      }
    });
    worker.once('error', error => finish(error));
    worker.once('exit', code => {
      if (!settled) finish(new Error('Isolated worker exited before result: ' + code));
    });
  });
}
)) {
            const [service, method] = message.method.slice(1).split('.');
            const allowed = {db:['all','get','values','run'],kv:['get','getMany','set','add','replace','delete','compareAndSwap','incr','decr','list','entries'],cache:['get','getMany','set','add','replace','delete','compareAndSwap','incr','decr'],tasks:['enqueue']};
            if (!allowed[service]?.includes(method) || !sdk[service]?.[method]) throw Error('Unsupported SDK method');
            const value = await sdk[service][method](...unpack(message.args));
            if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:true,value:pack(value)});
            return;
          }
          if (!api || typeof message.method !== 'string' || ['then','constructor','__proto__','prototype'].includes(message.method)) throw Error('Unsupported API method');
          const fn = api[message.method];
          if (typeof fn !== 'function') throw Error('Unsupported API method');
          const value = await fn(...unpack(message.args));
          if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:true,value:pack(value)});
        } catch(e) {
          if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:false,error:errorData(e)});
        }
      } else if (message.kind === 'result') {
        if (cpuSource) {
          try {
            if ((cpuTicks(cpuSource.file)-cpuSource.baseline)*1000/ticksPerSecond >= cpuTimeoutMs) {
              const e=Error('Worker CPU budget exceeded'); e.code='CPU_TIMEOUT'; finish(e); return;
            }
          } catch(e) { finish(e); return; }
        }
        if (message.ok) finish(null,unpack(message.result));
        else finish(restoreError(message.error));
      }
    });
    worker.once('error', error => finish(error));
    worker.once('exit', code => {
      if (!settled) finish(new Error('Isolated worker exited before result: ' + code));
    });
  });
}
