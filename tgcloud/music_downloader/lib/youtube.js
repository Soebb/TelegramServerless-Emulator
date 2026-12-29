import { downloadHls } from './hls.js';
import { fetch } from 'sdk';
import { parseUrl } from '../../lib/url.js';

const MAX_AUDIO = 30 * 1000 * 1000;
const VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;

export function youtubeVideoId(input) {
  let u;
  try { u = parseUrl(input); } catch { throw new Error('Invalid YouTube URL'); }
  if (u.protocol !== 'https:') throw new Error('YouTube links must use HTTPS');
  const host = u.hostname.toLowerCase();
  let id = '';
  if (host === 'youtu.be') id = u.pathname.split('/').filter(Boolean)[0] || '';
  else if (['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'].includes(host)) {
    if (u.pathname === '/watch') id = u.searchParams.get('v') || '';
    else {
      const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})(?:\/|$)/);
      if (m) id = m[1];
    }
  } else throw new Error('Unsupported YouTube host');
  if (!VIDEO_ID.test(id)) throw new Error('Could not find a valid YouTube video ID');
  return id;
}

function readConfig(html, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = html.match(new RegExp('"' + escaped + '"\\s*:\\s*"([^"]+)"'));
  return m?.[1] || '';
}

async function playerRequest(id, key, client, webVersion) {
  const context = client === 'ANDROID'
    ? { client: { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 30, hl: 'en', gl: 'US' } }
    : { client: { clientName: 'WEB', clientVersion: webVersion || '2.20261223.01.00', hl: 'en', gl: 'US' } };
  const res = await fetch('https://www.youtube.com/youtubei/v1/player?key=' + encodeURIComponent(key), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Origin': 'https://www.youtube.com' },
    body: JSON.stringify({ videoId: id, context })
  });
  if (!res.ok) throw new Error('YouTube player API HTTP ' + res.status);
  return await res.json();
}

function audioFormats(player) {
  const formats = [
    ...(player.streamingData?.adaptiveFormats || []),
    ...(player.streamingData?.formats || [])
  ];
  return formats.filter(f =>
    typeof f.url === 'string' &&
    /^audio\/mp4(?:;|$)/i.test(f.mimeType || '') &&
    Number(f.bitrate) > 0
  ).sort((a,b) => Number(b.bitrate || 0) - Number(a.bitrate || 0));
}

async function collect(res) {
  const declared = Number(res.headers.get('content-length') || 0);
  if (declared > MAX_AUDIO) throw new Error('Audio exceeds Telegram Serverless 30 MB response limit');
  let size = 0;
  const chunks = [];
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > MAX_AUDIO) throw new Error('Audio exceeds Telegram Serverless 30 MiB response limit');
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

export async function youtubeTrack(input) {
  const id = youtubeVideoId(input);
  const watch = await fetch('https://www.youtube.com/watch?v=' + id);
  if (!watch.ok) throw new Error('YouTube watch page HTTP ' + watch.status);
  const html = await watch.text();
  const apiKey = readConfig(html, 'INNERTUBE_API_KEY');
  if (!apiKey) throw new Error('Could not find YouTube InnerTube API key');
  const webVersion = readConfig(html, 'INNERTUBE_CLIENT_VERSION');

  let player, hlsPlayer;
  const diagnostics = [];
  for (const client of ['ANDROID', 'WEB']) {
    try {
      const candidate = await playerRequest(id, apiKey, client, webVersion);
      const status = String(candidate.playabilityStatus?.status || 'unknown');
      const count = audioFormats(candidate).length;
      const hls = Boolean(candidate.streamingData?.hlsManifestUrl);
      const streaming = Boolean(candidate.streamingData);
      const reason = String(candidate.playabilityStatus?.reason || '').replace(/[\r\n]+/g, ' ').slice(0, 100);
      diagnostics.push(client + ': ' + status + ', streaming=' + streaming + ', AAC=' + count + ', HLS=' + hls + (reason ? ', ' + reason : ''));
      if (candidate.playabilityStatus?.status === 'OK' && count) {
        player = candidate;
        break;
      }
      if (candidate.playabilityStatus?.status === 'OK' && hls && !hlsPlayer) hlsPlayer = candidate;
    } catch (e) {
      diagnostics.push(client + ': ' + String(e.message || e).replace(/[\r\n]+/g, ' ').slice(0, 100));
    }
  }
  player = player || hlsPlayer;
  if (!player) throw new Error('YouTube player: ' + diagnostics.join(' | '));

  const title = String(player.videoDetails?.title || 'YouTube audio');
  const artist = String(player.videoDetails?.author || 'Unknown');
  const formats = audioFormats(player);
  let streamError;
  for (const format of formats) {
    try {
      const media = parseUrl(format.url);
      if (media.protocol !== 'https:' || !(media.hostname === 'googlevideo.com' || media.hostname.endsWith('.googlevideo.com'))) {
        throw new Error('Unexpected YouTube media host');
      }
      const response = await fetch(media.toString());
      if (!response.ok) throw new Error('Audio stream HTTP ' + response.status);
      const contentType = response.headers.get('content-type') || '';
      if (!/^audio\/mp4(?:;|$)/i.test(contentType) && !/^application\/octet-stream/i.test(contentType)) {
        throw new Error('Unexpected audio content type: ' + contentType);
      }
      const bytes = await collect(response);
      if (!bytes.length) throw new Error('YouTube returned an empty audio stream');
      return { id, bytes, title, artist, format: 'm4a' };
    } catch (e) { streamError = e; }
  }
  const manifest = player.streamingData?.hlsManifestUrl || hlsPlayer?.streamingData?.hlsManifestUrl;
  if (manifest) {
    try {
      const bytes = await downloadHls(manifest, ['googlevideo.com']);
      return { id, bytes, title, artist, format: 'm4a' };
    } catch (e) { streamError = e; }
  }
  throw new Error('Unable to download a supported YouTube AAC or HLS stream: ' + String(streamError?.message || 'unknown error').slice(0,180));
}
