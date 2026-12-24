import { convertToMp3 } from '../audiojs/converter.js';
import { editMp3 } from './id3.js';

// Keep native MP3 streams intact; convert other supported audio in memory.
export async function prepareMp3(track, artwork) {
  let bytes = track.bytes;
  if (track.format !== 'mp3') {
    const result = await convertToMp3(bytes, {
      bitrate: 192, maxInputBytes: 30 * 1024 * 1024,
      maxOutputBytes: 30 * 1024 * 1024, maxDurationSeconds: 1200
    });
    bytes = result.bytes;
  }
  return editMp3(bytes, {
    title: track.title, artist: track.artist,
    artwork: artwork?.bytes, mime: artwork?.mime
  });
}
