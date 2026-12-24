import { kv } from 'sdk';
const key = id => 'channel-caption:' + String(id);
export async function get(id) { return await kv.get(key(id)) || {}; }
export async function set(id, field, value) {
  // CAS avoids losing a concurrent change to the other field.
  for (let i=0;i<8;i++) {
    const old = await kv.get(key(id));
    const next = {...(old || {}), [field]:value};
    const result = await kv.compareAndSwap(key(id), old, next);
    if (result.ok) return;
  }
  throw Error('Concurrent settings update; retry command');
}
export function channelId(value) {
  if (!/^-100\d+$/.test(String(value))) return null;
  const n=Number(value); return Number.isSafeInteger(n) ? n : null;
}
