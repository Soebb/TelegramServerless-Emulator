import { fetch } from 'sdk';

const LIMIT = 30 * 1000 * 1000;
const ID = /^[\\w-]{11}$/;

// These are public, unauthenticated InnerTube client contexts. They are
// compatibility fallbacks, not an attempt to impersonate an authenticated user.
const CLIENTS = [
  {
    name: 'ANDROID',
    context: {
      client: {
        clientName: 'ANDROID',
        clientVersion: '20.10.38',
        androidSdkVersion: 30,
        hl: 'en',
        gl: 'US',
      },
    },
  },
  {
    name: 'WEB',
    context: {
      client: {
        clientName: 'WEB',
        clientVersion: null, // filled from the watch page
        hl: 'en',
        gl: 'US',
      },
    },
  },
  {
    name: 'IOS',
    context: {
      client: {
        clientName: 'IOS',
        clientVersion: '19.45.4',
        deviceModel: 'iPhone16,2',
        hl: 'en',
        gl: 'US',
      },
    },
  },
  {
    name: 'TVHTML5',
    context: {
      client: {
        clientName: 'TVHTML5',
        clientVersion: '7.20250219.01.00',
        hl: 'en',
        gl: 'US',
      },
    },
  },
];

export function youtubeVideoId(input) {
  let u;
  try { u = new URL(input); } catch { throw Error('Invalid YouTube URL'); }
  if (u.protocol !== 'https:') throw Error('YouTube links must use HTTPS');

  const host = u.hostname.toLowerCase();
  let id = '';
  if (host === 'youtu.be') id = u.pathname.split('/').filter(Boolean)[0] || '';
  else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
    if (u.pathname === '/watch') id = u.searchParams.get('v') || '';
    else id = u.pathname.match(/^\\/(?:shorts|embed|live)\\/([\\w-]{11})(?:\\/|$)/)?.[1] || '';
  } else throw Error('Unsupported YouTube host');

  if (!ID.test(id)) throw Error('Could not find a valid YouTube video ID');
  return id;
}

function config(html, key) {
  const match = html.match(new RegExp('"' + key + '"\\\\s*:\\\\s*"([^"]+)"'));
  return match?.[1] || '';
}

function reasonOf(player) {
  const status = player?.playabilityStatus?.status || 'UNKNOWN';
  const reason = player?.playabilityStatus?.reason || '';
  const subreason = player?.playabilityStatus?.messages?.filter(Boolean).join(' ') || '';
  return { status, reason: [reason, subreason].filter(Boolean).join(' — ') };
}

async function requestPlayer(id, key, client, webVersion) {
  const context = structuredClone(client.context);
  if (client.name === 'WEB') context.client.clientVersion = webVersion || '2.20261223.01.00';

  const response = await fetch(
    'https://www.youtube.com/youtubei/v1/player?key=' + encodeURIComponent(key),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://www.youtube.com',
      },
      body: JSON.stringify({ videoId: id, context }),
    },
  );
  if (!response.ok) throw Error('InnerTube HTTP ' + response.status);
  return response.json();
}

function audioFormats(player) {
  return [
    ...(player.streamingData?.adaptiveFormats || []),
    ...(player.streamingData?.formats || []),
  ]
    .filter(format =>
      typeof format.url === 'string' &&
      /^audio\\/mp4(?:;|$)/i.test(format.mimeType || '') &&
      Number(format.bitrate) > 0,
    )
    .sort((a, b) => b.bitrate - a.bitrate);
}

function diagnosticError(attempts) {
  const summary = attempts.map(({ client, status, reason, error }) => {
    const detail = error || reason || 'No direct AAC/MP4 format';
    return client + '=' + status + (detail ? ' (' + detail + ')' : '');
  }).join('; ');

  const blocked = attempts.some(item =>
    /LOGIN_REQUIRED|Sign in to confirm|not a bot|confirm you.re not a bot|age verification/i
      .test([item.status, item.reason, item.error].join(' ')),
  );

  if (blocked) {
    return new Error(
      'YouTube refused playback for the unauthenticated client requests. ' +
      'This may be an IP/reputation restriction on the GitHub Actions runner; ' +
      'it is not evidence that signature deciphering is needed. Per-client results: ' +
      summary,
    );
  }

  return new Error(
    'No client returned a directly downloadable AAC/MP4 stream. ' +
    'Formats requiring signature deciphering or SABR are not supported. Per-client results: ' +
    summary,
  );
}

async function collect(response) {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > LIMIT) throw Error('Audio exceeds Telegram Serverless 30 MB response limit');

  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > LIMIT) throw Error('Audio exceeds Telegram Serverless 30 MiB response limit');
    chunks.push(chunk);
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export async function youtubeTrack(input) {
  const id = youtubeVideoId(input);
  const watch = await fetch('https://www.youtube.com/watch?v=' + id);
  if (!watch.ok) throw Error('YouTube watch page HTTP ' + watch.status);

  const html = await watch.text();
  const key = config(html, 'INNERTUBE_API_KEY');
  const webVersion = config(html, 'INNERTUBE_CLIENT_VERSION');
  if (!key) throw Error('Could not find YouTube InnerTube API key');

  let selectedPlayer;
  let selectedFormats;
  const attempts = [];

  for (const client of CLIENTS) {
    try {
      const player = await requestPlayer(id, key, client, webVersion);
      const { status, reason } = reasonOf(player);
      const available = audioFormats(player);
      attempts.push({
        client: client.name,
        status,
        reason: reason || (available.length ? 'Direct AAC/MP4 available' : 'No direct AAC/MP4 format'),
      });

      if (status === 'OK' && available.length) {
        selectedPlayer = player;
        selectedFormats = available;
        break;
      }
    } catch (error) {
      attempts.push({
        client: client.name,
        status: 'REQUEST_ERROR',
        error: String(error?.message || error).slice(0, 180),
      });
    }
  }

  if (!selectedPlayer) throw diagnosticError(attempts);

  const title = String(selectedPlayer.videoDetails?.title || 'YouTube audio');
  const artist = String(selectedPlayer.videoDetails?.author || 'Unknown');
  let streamError;

  for (const format of selectedFormats) {
    try {
      const mediaUrl = new URL(format.url);
      if (
        mediaUrl.protocol !== 'https:' ||
        !(mediaUrl.hostname === 'googlevideo.com' || mediaUrl.hostname.endsWith('.googlevideo.com'))
      ) throw Error('Unexpected YouTube media host');

      const response = await fetch(mediaUrl.toString());
      if (!response.ok) throw Error('Audio stream HTTP ' + response.status);

      const type = response.headers.get('content-type') || '';
      if (!/^audio\\/mp4(?:;|$)/i.test(type) && !/^application\\/octet-stream/i.test(type)) {
        throw Error('Unexpected audio content type: ' + type);
      }

      const bytes = await collect(response);
      if (!bytes.length) throw Error('YouTube returned an empty audio stream');
      return { id, bytes, title, artist, format: 'm4a' };
    } catch (error) {
      streamError = error;
    }
  }

  throw Error(
    'Unable to download a supported YouTube AAC stream: ' +
    String(streamError?.message || 'unknown error').slice(0, 180),
  );
}
