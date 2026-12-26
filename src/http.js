// Host-side HTTP adapter. No network access is exposed except through this SDK.
const LIMIT = 30 * 1024 * 1024;
export class InputFile {
  constructor(bytes, filename, options = {}) {
    if (!ArrayBuffer.isView(bytes) && Object.prototype.toString.call(bytes) !== '[object ArrayBuffer]') throw new TypeError('Expected bytes');
    this.bytes = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes);
    this.filename = String(filename);
    this.type = options.type || 'application/octet-stream';
  }
}
export class FormData {
  constructor() { this.parts = []; }
  append(name, value) { this.parts.push([String(name), value]); }
}
export function encodeForm(form) {
  const out = new globalThis.FormData();
  for (const [name, value] of form.parts) {
    if (value instanceof InputFile) out.append(name, new Blob([value.bytes], { type: value.type }), value.filename);
    else out.append(name, String(value));
  }
  return out;
}
function body(kind, value) {
  const types = { json: 'application/json', form: 'application/x-www-form-urlencoded', text: 'text/plain' };
  const data = kind === 'json' ? JSON.stringify(value) : kind === 'form' ? new URLSearchParams(value).toString() : String(value);
  return { kind, data, type: types[kind] };
}
export function createFetch(transport = globalThis.fetch) {
  const fetch = async (url, options = {}) => {
    const headers = new Headers(options.headers);
    let data = options.body;
    if (data instanceof FormData) data = encodeForm(data);
    else if (data instanceof InputFile) { if (!headers.has('content-type')) headers.set('content-type', data.type); data = data.bytes; }
    else if (data && typeof data === 'object' && data.kind && 'data' in data) {
      if (!headers.has('content-type')) headers.set('content-type', data.type);
      data = data.data;
    }
    const response = await transport(url, { ...options, headers, body: data });
    let used = false;
    async function* chunks() {
      if (used) throw new Error('Body already consumed');
      used = true;
      if (!response.body) return;
      const reader = response.body.getReader();
      let size = 0;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > LIMIT) throw new RangeError('Response exceeds 30 MB');
          yield value;
        }
      } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
    }
    const stream = { [Symbol.asyncIterator]: chunks, async bytes() {
      const parts = []; let size = 0;
      for await (const part of chunks()) { parts.push(part); size += part.length; }
      const result = new Uint8Array(size); let offset = 0;
      for (const part of parts) { result.set(part, offset); offset += part.length; }
      return result;
    }};
    const text = async () => new TextDecoder().decode(await stream.bytes());
    return { status: response.status, statusText: response.statusText, ok: response.ok, url: response.url,
      headers: response.headers, body: stream, text, json: async () => JSON.parse(await text()) };
  };
  fetch.body = { json: v => body('json', v), form: v => body('form', v), text: v => body('text', v) };
  return fetch;
}
