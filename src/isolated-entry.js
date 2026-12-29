import { parentPort, workerData } from 'node:worker_threads';
import { invoke } from './runtime.js';

// Deliberately limited to standalone handlers: no host SDK bridge yet.
try {
  const { root, name, payload, update, ctx } = workerData;
  const result = await invoke(root, name, payload, { update, ctx });
  parentPort.postMessage({ ok: true, result });
} catch (error) {
  parentPort.postMessage({ ok: false, error: {
    name: error.name, message: error.message, code: error.code
  }});
}
