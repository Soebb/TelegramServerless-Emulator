import { readFile, writeFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { performance } from 'node:perf_hooks';

const [bundlePath, inputPath, outputPath] = process.argv.slice(2);
if (!bundlePath || !inputPath || !outputPath) {
  throw new Error('Usage: node --experimental-vm-modules scripts/test-audiojs-vm.mjs <converter.js> <input.m4a> <output.mp3>');
}

// Load the single, prebuilt AudioJS ES module. Its dependencies are bundled;
// no npm install, package resolution, or Node APIs are needed by the converter.
const bundle = await readFile(bundlePath, 'utf8');
if (!bundle.includes('convertToMp3') || !bundle.includes('audioJsCapabilities')) {
  throw new Error('AudioJS converter.js does not look like the expected standalone bundle');
}
const input = new Uint8Array(await readFile(inputPath));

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
  WebAssembly: undefined,
  URL,
  URLSearchParams,
  crypto: webcrypto,
  performance,
  fetch: () => { throw new Error('Unexpected network access in standalone converter'); },
  queueMicrotask,
  atob,
  btoa,
});

if (vm.runInContext('typeof WebAssembly !== "undefined" || typeof process !== "undefined" || typeof Buffer !== "undefined" || typeof require !== "undefined" || typeof setTimeout !== "undefined"', sandbox)) {
  throw new Error('Node-only or unavailable runtime globals unexpectedly exposed in the V8 sandbox');
}

const module = new vm.SourceTextModule(bundle, {
  context: sandbox,
  identifier: 'tgcloud/music_downloader/lib/audiojs/converter.js',
});
await module.link(async (specifier) => {
  throw new Error('Standalone bundle unexpectedly imports external module: ' + specifier);
});
await module.evaluate();

const { convertToMp3, audioJsCapabilities } = module.namespace;
if (typeof convertToMp3 !== 'function' || audioJsCapabilities?.ffmpegRequired !== false) {
  throw new Error('Standalone AudioJS API is missing or invalid');
}

console.log('Sandbox: WebAssembly disabled; Node-only globals hidden');
console.log('Bundle bytes:', Buffer.byteLength(bundle));
console.log('Bundle path:', bundlePath);
console.log('Bundle contains MP4 fallback:', bundle.includes('No supported AAC track in MP4'));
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
