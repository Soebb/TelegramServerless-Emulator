import { Worker } from 'node:worker_threads';
import path from 'node:path';

// Experimental standalone execution. No SDK or host resources are transferred.
export function invokeIsolated(root, name, payload, {
  update = {}, ctx = {}, heapMb = 128, wallTimeoutMs = 3000
} = {}) {
  for (const [key, value] of Object.entries({ heapMb, wallTimeoutMs })) {
    if (!Number.isSafeInteger(value) || value < 1) throw new RangeError('Invalid ' + key);
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./isolated-entry.js', import.meta.url), {
      workerData: { root: path.resolve(root), name, payload, update, ctx },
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
    worker.once('message', message => {
      if (message.ok) finish(null, message.result);
      else {
        const error = new Error(message.error.message);
        error.name = message.error.name;
        if (message.error.code) error.code = message.error.code;
        finish(error);
      }
    });
    worker.once('error', error => finish(error));
    worker.once('exit', code => {
      if (!settled) finish(new Error('Isolated worker exited before result: ' + code));
    });
  });
}
