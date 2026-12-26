import { InputFile, FormData, encodeForm, createFetch } from './http.js';
import { validateBotApi } from './bot-api-validation.js';
export { BotApiValidationError } from './bot-api-validation.js';
export class BotApiError extends Error {
  constructor(method, code, description, parameters) {
    super(description); this.name = 'BotApiError'; Object.assign(this, { method, code, description, parameters });
  }
}
export function botApi({ token, transport = globalThis.fetch, mock = async (method, params) => {
  console.log(JSON.stringify({ method, params })); return { message_id: 1, chat: { id: params?.chat_id } };
} } = {}) {
  const http = createFetch(transport);
  async function call(method, params = {}) {
    validateBotApi(method, params);
    if (!token) return mock(method, params);
    const form = new FormData(); let n = 0, files = 0;
    function encode(value) {
      if (value instanceof InputFile) {
        if (value.bytes.byteLength > 50 * 1024 * 1024) throw new RangeError('File exceeds 50 MB');
        const key = 'file' + (++n); form.append(key, value); files++; return 'attach://' + key;
      }
      if (Array.isArray(value)) return value.map(encode);
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v]) => [k,encode(v)]));
      return value;
    }
    const fields = encode(params);
    for (const [k,v] of Object.entries(fields)) if (v !== undefined) form.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    const url = 'https://api.telegram.org/bot' + token + '/' + method;
    const res = await http(url, { method: 'POST', body: files ? form : http.body.json(fields) });
    const data = await res.json();
    if (!data.ok) throw new BotApiError(method, data.error_code || res.status, data.description || 'Bot API error', data.parameters);
    return data.result;
  }
  async function getFileStream(id) {
    if (!token) throw new Error('BOT_TOKEN required for file download');
    const file = await call('getFile', { file_id: id });
    if (file.file_size > 20 * 1024 * 1024) throw new RangeError('File exceeds 20 MB');
    const res = await transport('https://api.telegram.org/file/bot' + token + '/' + file.file_path);
    if (!res.ok) throw new Error('File download failed');
    const body = { async *[Symbol.asyncIterator]() {
      const reader = res.body.getReader(); let size = 0;
      try { for (;;) { const {value,done} = await reader.read(); if (done) break;
        size += value.byteLength; if (size > 20 * 1024 * 1024) throw new RangeError('File exceeds 20 MB'); yield value;
      }} finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
    }, async bytes() { const parts = []; let size = 0; for await (const p of this) { parts.push(p); size += p.length; }
      const out = new Uint8Array(size); let offset = 0; for (const p of parts) { out.set(p,offset); offset += p.length; } return out;
    }};
    return { file, body };
  }
  return new Proxy({ getFileStream, getFileContent: async id => (await getFileStream(id)).body.bytes() }, {
    get(target, key) { if (key in target) return target[key]; if (typeof key === 'string') return params => call(key, params); }
  });
}
