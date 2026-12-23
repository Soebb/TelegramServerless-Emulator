import { readFile, writeFile } from 'node:fs/promises';
import { editMp3 } from '../tgcloud/music_editor/lib/id3.js';
const [input, output, title, artist, cover] = process.argv.slice(2);
if (!input || !output || !title || !artist) throw Error('Usage: node scripts/edit-audio.mjs input output title artist [cover]');
const bytes = await readFile(input);
if (bytes.length > 20 * 1024 * 1024) throw Error('Input exceeds 20 MiB');
let artwork, mime;
if (cover) {
  artwork = await readFile(cover);
  if (artwork.length > 5 * 1024 * 1024) throw Error('Cover exceeds 5 MiB');
  if (artwork[0] === 255 && artwork[1] === 216) mime = 'image/jpeg';
  else if (artwork.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) mime = 'image/png';
  else throw Error('Cover must be JPEG or PNG');
}
const edited = editMp3(bytes, {title, artist, artwork, mime});
await writeFile(output, edited);
console.log('Wrote', edited.length, 'bytes');
