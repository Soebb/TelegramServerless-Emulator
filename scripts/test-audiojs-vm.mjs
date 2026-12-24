import { readFile, writeFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { performance } from 'node:perf_hooks';

const [partsDir, inputPath, outputPath] = process.argv.slice(2);
if (!partsDir || !inputPath || !outputPath) {
  throw new Error('Usage: node --experimental-vm-modules scripts/test-audiojs-vm.mjs <bundle-parts-dir> <input.m4a> <output.mp3>');
}

// The source repository is private, so the standalone bundle is vendored in
// this repository as base64 text chunks. Reassemble it outside the sandbox.
const chunks = [];
for (let i = 0; i < 23; i++) {
  const name = `converter.js.b64.${String(i).padStart(2, '0')}`;
  chunks.push(await readFile(`${partsDir}/${name}`, 'utf8'));
}
const bundle = Buffer.from(chunks.join(''), 'base64').toString('utf8');
if (!bundle.startsWith('var __defProp')) {
  throw new Error('Reassembled AudioJS bundle does not look valid');
}
const input = new Uint8Array(await readFile(inputPath));

// Deliberately do not expose Node-only globals such as process, Buffer,
// require, filesystem APIs, Node timers, or fetch to the converter module.
const sandbox = vm.createContext({
  console,
  TextEncoder,
  TextDecoder,
  Uint8Array,
  Uint16Array,
  Uint32Array,
  Int8Array,
  Int16Array,
  Int32Array,
  Float32Array,
  Float64Array,
  ArrayBuffer,
  DataView,
  BigInt,
  WebAssembly,
  URL,
  URLSearchParams,
  crypto: webcrypto,
  performance,
  fetch,
  queueMicrotask,
  atob,
  btoa,
});

if (vm.runInContext('typeof process !== "undefined" || typeof Buffer !== "undefined" || typeof require !== "undefined" || typeof setTimeout !== "undefined" || typeof fetch !== "undefined"', sandbox)) {
  throw new Error('Node-only or unavailable runtime globals unexpectedly exposed in the V8 sandbox');
}

const module = new vm.SourceTextModule(bundle, {
  context: sandbox,
  identifier: 'audiojs-converter.js',
});
await module.link(async (specifier) => {
  throw new Error('Standalone bundle unexpectedly imports external module: ' + specifier);
});
await module.evaluate();

const { convertToMp3, audioJsCapabilities } = module.namespace;
if (typeof convertToMp3 !== 'function' || audioJsCapabilities?.ffmpegRequired !== false) {
  throw new Error('Standalone AudioJS API is missing or invalid');
}

console.log('Sandbox: WebAssembly available; Node-only globals hidden');
console.log('Input bytes:', input.byteLength);
const result = await convertToMp3(input, {
  bitrate: 192,
  sampleRate: 44100,
  channels: 2,
  maxInputBytes: 30_000_000,
  maxOutputBytes: 30_000_000,
  maxDurationSeconds: 20 * 60,
});

if (!(result.bytes instanceof Uint8Array) || result.bytes.length < 4) {
  throw new Error('AudioJS returned an empty or invalid MP3');
}
await writeFile(outputPath, result.bytes);
console.log(JSON.stringify({
  output: outputPath,
  bytes: result.bytes.length,
  mimeType: result.mimeType,
  bitrate: result.bitrate,
  sampleRate: result.sampleRate,
  channels: result.channels,
  durationSeconds: Number(result.durationSeconds.toFixed(2)),
}, null, 2));
