import { Worker } from 'node:worker_threads';
import path from 'node:path';
import { pack, unpack, errorData, restoreError } from './worker-wire.js';

// Experimental: only Bot API calls are bridged. Other host SDK services are not.
export function invokeIsolated(root, name, payload, {
  update = {}, ctx = {}, heapMb = 128, wallTimeoutMs = 3000, api = null
} = {}) {
  for (const [key, value] of Object.entries({ heapMb, wallTimeoutMs })) {
    if (!Number.isSafeInteger(value) || value < 1) throw new RangeError('Invalid ' + key);
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./isolated-entry.js', import.meta.url), {
      workerData: { root: path.resolve(root), name, payload, update, ctx, bridgeApi: !!api },
      resourceLimits: { maxOldGenerationSizeMb: heapMb }
    });
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error); else resolve(value);
      void worker.terminate();
    };
    const timer = setTimeout(() => {
      const error = new Error('Isolated handler wall timeout exceeded');
      error.code = 'WALL_TIMEOUT';
      finish(error);
    }, wallTimeoutMs);
    worker.on('message', async message => {
      if (settled) return;
      if (message.kind === 'call') {
        try {
          if (!api || typeof message.method !== 'string' || ['then','constructor','__proto__','prototype'].includes(message.method)) throw Error('Unsupported API method');
          const fn = api[message.method];
          if (typeof fn !== 'function') throw Error('Unsupported API method');
          const value = await fn(...unpack(message.args));
          if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:true,value:pack(value)});
        } catch(e) {
          if (!settled) worker.postMessage({kind:'reply',id:message.id,ok:false,error:errorData(e)});
        }
      } else if (message.kind === 'result') {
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
