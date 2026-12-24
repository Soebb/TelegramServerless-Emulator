import { readFile, writeFile } from 'node:fs/promises';
import { convertToMp3 } from '../lib/audiojs/converter.js';

const [inputPath, outputPath] = process.argv.slice(2);
if (!inputPath || !outputPath) {
  throw new Error('Usage: node tgcloud/music_downloader/audiojs/convert.mjs <input.m4a> <output.mp3>');
}

const input = new Uint8Array(await readFile(inputPath));
console.log(`Input: ${input.length} bytes`);
const result = await convertToMp3(input, {
  bitrate: 192,
  sampleRate: 44100,
  channels: 2,
  maxInputBytes: 30_000_000,
  maxOutputBytes: 30_000_000,
  maxDurationSeconds: 20 * 60,
});
if (!result.bytes || result.bytes.length < 4) throw new Error('AudioJS returned an empty MP3');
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
