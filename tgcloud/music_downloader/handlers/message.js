import { api, InputFile, fetch } from 'sdk';
import { soundcloudTrack } from '../lib/soundcloud.js';
import { youtubeTrack } from '../lib/youtube.js';
import { prepareMp3 } from '../lib/prepare-mp3.js';
import { inspectSource } from '../lib/source-probe.js';
import { parseUrl } from '../../lib/url.js';

async function downloadArtwork(url, allowedHosts, maxBytes) {
  try {
    const u = parseUrl(url);
    if (u.protocol !== 'https:' || !allowedHosts.some(host => u.hostname === host || u.hostname.endsWith('.' + host))) return;
    const r = await fetch(u.toString());
    const mime = r.headers.get('content-type')?.split(';')[0];
    if (!r.ok || mime !== 'image/jpeg' && mime !== 'image/png') return;
    const chunks = []; let size = 0;
    for await (const part of r.body) {
      size += part.length;
      if (size > maxBytes) return;
      chunks.push(part);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const part of chunks) { bytes.set(part, offset); offset += part.length; }
    return { bytes, mime };
  } catch { return; }
}

export default async function(message) {
  if (!message?.chat?.id || !message.text) return;
  const chat_id = message.chat.id, input = message.text.trim();
  if (input.split(/\s+/)[0].split('@')[0] === '/probe') {
    const globals = ['WebAssembly','Worker','TextEncoder','TextDecoder','Uint8Array','URL','ReadableStream','Buffer','process','eval','Function'];
    await api.sendMessage({ chat_id, text: globals.map(n => n + ': ' + typeof globalThis[n]).join('\n') });
    return;
  }

  if (/^https:\/\/(?:www\.|on\.)?soundcloud\.com\//i.test(input)) {
    try {
      const track = await soundcloudTrack(input);
      const cover = track.artwork
        ? await downloadArtwork(track.artwork, ['sndcdn.com'], 2 * 1024 * 1024) : null;
      const bytes = await prepareMp3(track, cover);
      await api.sendAudio({
        chat_id,
        audio: new InputFile(bytes, 'track.mp3', { type: 'audio/mpeg' }),
        title: track.title.slice(0,64), performer: track.artist.slice(0,64)
      });
    } catch (e) {
      await api.sendMessage({ chat_id, text: 'SoundCloud download failed: ' + String(e.message || e).slice(0,300) });
    }
    return;
  }

  if (/^https:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i.test(input)) {
    try {
      const track = await youtubeTrack(input);
      const cover = await downloadArtwork('https://i.ytimg.com/vi/' + track.id + '/hqdefault.jpg', ['i.ytimg.com'], 200 * 1024);
      const bytes = await prepareMp3(track, cover);
      const params = {
        chat_id,
        audio: new InputFile(bytes, 'track.mp3', { type: 'audio/mpeg' }),
        title: track.title.slice(0,64), performer: track.artist.slice(0,64)
      };
      if (cover?.mime === 'image/jpeg') params.thumbnail = new InputFile(cover.bytes, 'cover.jpg', { type: 'image/jpeg' });
      await api.sendAudio(params);
    } catch (e) {
      await api.sendMessage({ chat_id, text: 'YouTube download failed: ' + String(e.message || e).slice(0,300) });
    }
    return;
  }

  const source = await inspectSource(input);
  await api.sendMessage({ chat_id, text: source || 'Send a public YouTube or SoundCloud track URL. /probe checks runtime capabilities.' });
}
