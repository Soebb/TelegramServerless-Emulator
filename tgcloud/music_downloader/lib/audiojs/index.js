import decode from '@audio/decode';
import encode from '@audio/encode';

const DEFAULTS = Object.freeze({
  bitrate: 192,
  sampleRate: 44100,
  channels: 2,
  maxInputBytes: 30_000_000,
  maxOutputBytes: 30_000_000,
  maxDurationSeconds: 20 * 60,
  quality: undefined,
});

function asBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  throw new TypeError('Input must be Uint8Array, ArrayBuffer, or another ArrayBuffer view');
}

function validateOptions(options) {
  const o = { ...DEFAULTS, ...options };
  if (![1, 2].includes(o.channels)) throw new RangeError('Output channels must be 1 or 2');
  if (![32000, 44100, 48000].includes(o.sampleRate)) throw new RangeError('Output sample rate must be 32000, 44100, or 48000 Hz');
  if (![64, 96, 112, 128, 160, 192, 224, 256, 320].includes(o.bitrate)) {
    throw new RangeError('Unsupported MP3 bitrate; use 64–320 kbps');
  }
  for (const key of ['maxInputBytes', 'maxOutputBytes', 'maxDurationSeconds']) {
    if (!Number.isFinite(o[key]) || o[key] <= 0) throw new RangeError(key + ' must be a positive number');
  }
  return o;
}

function prepareChannels(channelData, targetChannels) {
  if (!Array.isArray(channelData) || channelData.length === 0) {
    throw new Error('Decoder returned no audio channels');
  }
  const channels = channelData.map(ch => ch instanceof Float32Array ? ch : Float32Array.from(ch));
  const frames = channels[0].length;
  if (!frames || channels.some(ch => ch.length !== frames)) {
    throw new Error('Decoded channel data is empty or inconsistent');
  }

  if (targetChannels === 1) {
    if (channels.length === 1) return channels;
    const mono = new Float32Array(frames);
    for (const ch of channels) {
      for (let i = 0; i < frames; i++) mono[i] += ch[i] / channels.length;
    }
    return [mono];
  }

  if (channels.length === 1) return [channels[0], channels[0]];
  if (channels.length === 2) return channels;

  // Fold additional channels down to stereo. Keep L/R as the anchors and
  // distribute the remaining channels evenly rather than silently dropping them.
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const extraCount = channels.length - 2;
  const extraGain = extraCount ? 0.5 / extraCount : 0;
  for (let i = 0; i < frames; i++) {
    let l = channels[0][i], r = channels[1][i];
    for (let c = 2; c < channels.length; c++) {
      const sample = channels[c][i] * extraGain;
      l += sample;
      r += sample;
    }
    left[i] = Math.max(-1, Math.min(1, l));
    right[i] = Math.max(-1, Math.min(1, r));
  }
  return [left, right];
}

function assertOutput(bytes, maxBytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 4) {
    throw new Error('MP3 encoder returned an empty or invalid result');
  }
  if (bytes.length > maxBytes) {
    throw new Error('Encoded MP3 exceeds maxOutputBytes (' + maxBytes + ')');
  }
  // Accept an optional ID3 header followed by an MPEG audio frame sync.
  let offset = 0;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33 && bytes.length >= 10) {
    offset = 10 + (bytes[6] << 21 | bytes[7] << 14 | bytes[8] << 7 | bytes[9]);
  }
  let validFrame = false;
  for (let i = offset; i + 1 < Math.min(bytes.length, offset + 4096); i++) {
    if (bytes[i] === 0xff && (bytes[i + 1] & 0xe0) === 0xe0) { validFrame = true; break; }
  }
  if (!validFrame) throw new Error('Encoder output does not contain a valid MPEG audio frame');
}

/**
 * Decode supported audio/container bytes with AudioJS and encode them as MP3.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} input Encoded source bytes.
 * @param {object} options Conversion options: bitrate, sampleRate, channels,
 *   maxInputBytes, maxOutputBytes, maxDurationSeconds, meta.
 * @returns {Promise<{bytes: Uint8Array, mimeType: string, extension: string,
 *   sampleRate: number, channels: number, durationSeconds: number, bitrate: number}>}
 */
export async function convertToMp3(input, options = {}) {
  const o = validateOptions(options);
  const source = asBytes(input);
  if (!source.byteLength) throw new Error('Input audio is empty');
  if (source.byteLength > o.maxInputBytes) {
    throw new Error('Input exceeds maxInputBytes (' + o.maxInputBytes + ')');
  }

  let decoded;
  try {
    decoded = await decode(source);
  } catch (error) {
    throw new Error('AudioJS could not decode this input: ' + String(error?.message || error), { cause: error });
  }

  const sourceRate = Number(decoded?.sampleRate);
  if (!Number.isFinite(sourceRate) || sourceRate < 1) throw new Error('Decoder returned an invalid sample rate');
  const prepared = prepareChannels(decoded.channelData, o.channels);
  const frameCount = prepared[0].length;
  const durationSeconds = frameCount / sourceRate;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new Error('Decoded audio has an invalid duration');
  if (durationSeconds > o.maxDurationSeconds) {
    throw new Error('Audio duration exceeds maxDurationSeconds (' + o.maxDurationSeconds + ' seconds)');
  }

  const encoderOptions = {
    sampleRate: o.sampleRate,
    channels: o.channels,
    bitrate: o.bitrate,
  };
  if (o.quality !== undefined) encoderOptions.quality = o.quality;
  if (o.meta && typeof o.meta === 'object') encoderOptions.meta = o.meta;

  let bytes;
  try {
    bytes = await encode.mp3(prepared, encoderOptions);
  } catch (error) {
    throw new Error('AudioJS MP3 encoding failed: ' + String(error?.message || error), { cause: error });
  }
  assertOutput(bytes, o.maxOutputBytes);

  return {
    bytes,
    mimeType: 'audio/mpeg',
    extension: 'mp3',
    sampleRate: o.sampleRate,
    channels: o.channels,
    durationSeconds,
    bitrate: o.bitrate,
  };
}

export const audioJsCapabilities = Object.freeze({
  decoder: '@audio/decode',
  encoder: '@audio/encode',
  output: 'mp3',
  ffmpegRequired: false,
  sourceFormats: [
    'mp3', 'wav', 'flac', 'ogg/vorbis', 'opus', 'm4a/aac/alac',
    'mp4 audio tracks', 'webm/mkv audio tracks', 'aiff', 'caf',
    'qoa', 'amr', 'wma', 'ape', 'wavpack', 'tta', 'mpc', 'dsd'
  ],
});
