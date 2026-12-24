import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { patchAudioJs } from '../src/audiojs-wasm-adapter.js';

test('AudioJS embedded WASM loader does not require fetch', async () => {
  const source = await readFile(new URL('../tgcloud/music_downloader/audiojs/converter.js', import.meta.url), 'utf8');
  const patched = patchAudioJs(source);
  const start = patched.indexOf('async function w3(');
  const end = patched.indexOf('function o()', start);
  assert.ok(start >= 0 && end > start);
  assert.ok(patched.slice(start, end).includes('WebAssembly.instantiate(A2, g22)'));
  assert.doesNotMatch(patched.slice(start, end), /\bfetch\s*\(/);
});
