// Local Node diagnostic only; not a Telegram platform measurement.
const mib = Number(process.argv[2] ?? 16);
if (!Number.isInteger(mib) || mib < 1 || mib > 256) throw Error('Use 1..256 MiB');
const before = process.memoryUsage();
const buffer = new ArrayBuffer(mib * 1024 * 1024);
const view = new Uint8Array(buffer);
for (let i = 0; i < view.length; i += 4096) view[i] = 1;
const after = process.memoryUsage();
console.log(JSON.stringify({ runtime: 'Node.js (not Telegram)', allocatedMiB: mib, before, after,
  delta: Object.fromEntries(Object.keys(after).map(k => [k, after[k] - before[k]])),
  note: 'arrayBuffers and external are not the same as heapUsed; no platform limit is enforced by this probe.' }, null, 2));
