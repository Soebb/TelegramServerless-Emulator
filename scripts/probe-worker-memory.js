// Local experiment only. Does not execute bot code or measure Telegram.
import { Worker, isMainThread, parentPort, workerData, resourceLimits } from 'node:worker_threads';
if (isMainThread) {
  const heapMiB = Number(process.argv[2] ?? 128);
  const targetMiB = Number(process.argv[3] ?? 160);
  if (!Number.isInteger(heapMiB) || heapMiB < 16 || heapMiB > 512 ||
      !Number.isInteger(targetMiB) || targetMiB < 1 || targetMiB > 512)
    throw Error('Usage: node scripts/probe-worker-memory.js [heap 16..512 MiB] [target 1..512 MiB]');
  const worker = new Worker(new URL(import.meta.url), {
    workerData: { targetMiB }, resourceLimits: { maxOldGenerationSizeMb: heapMiB }
  });
  const timer = setTimeout(() => { console.error('Probe timed out'); worker.terminate(); }, 15000);
  worker.on('message', data => console.log(JSON.stringify(data)));
  worker.on('error', error => console.error('Worker error:', error.code, error.message));
  worker.on('exit', code => { clearTimeout(timer); console.log('Worker exit code:', code); });
} else {
  parentPort.postMessage({ resourceLimits, before: process.memoryUsage() });
  // Keep ordinary JS objects alive, unlike an ArrayBuffer allocation.
  const chunks = [];
  for (let i = 0; i < workerData.targetMiB; i++) {
    chunks.push(new Array(128 * 1024).fill(i + 0.25));
  }
  parentPort.postMessage({ completed: true, chunks: chunks.length, memory: process.memoryUsage() });
}
