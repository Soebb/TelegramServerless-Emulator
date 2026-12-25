import { api } from 'sdk';

// Runtime feature probe. No user data, network requests or persistent state.
export default async function (message) {
  if (message.chat?.type !== 'private' || !message.chat?.id) return;
  if (!/^\/(start|test)(?:@\w+)?(?:\s|$)/i.test(message.text || '')) return;
  const checks = [
    ['globalThis', () => typeof globalThis === 'object'],
    ['Uint8Array', () => typeof Uint8Array === 'function' && new Uint8Array([42])[0] === 42],
    ['ArrayBuffer', () => typeof ArrayBuffer === 'function' && new ArrayBuffer(4).byteLength === 4],
    ['DataView', () => { const d = new DataView(new ArrayBuffer(4)); d.setUint32(0, 123); return d.getUint32(0) === 123; }],
    ['Float32Array', () => typeof Float32Array === 'function' && new Float32Array([1.5])[0] === 1.5],
    ['Int16Array', () => typeof Int16Array === 'function' && new Int16Array([-123])[0] === -123],
    ['Promise', () => typeof Promise === 'function' && Promise.resolve(1) instanceof Promise],
    ['TextEncoder', () => new TextEncoder().encode('abc').length === 3],
    ['TextDecoder', () => new TextDecoder().decode(new Uint8Array([65])) === 'A'],
    ['Buffer', () => typeof Buffer !== 'undefined' && Buffer.from('abc').toString('base64') === 'YWJj'],
    ['atob', () => typeof atob === 'function' && atob('YQ==') === 'a'],
    ['btoa', () => typeof btoa === 'function' && btoa('a') === 'YQ=='],
    ['WebAssembly', () => typeof WebAssembly !== 'undefined'],
    ['require', () => typeof require === 'function'],
    ['process', () => typeof process !== 'undefined'],
    ['setTimeout', () => typeof setTimeout === 'function'],
    ['ReadableStream', () => typeof ReadableStream === 'function'],
    ['fetch', () => typeof fetch === 'function'],
    ['structuredClone', () => typeof structuredClone === 'function' && structuredClone({a:1}).a === 1],
    ['BigInt', () => typeof BigInt === 'function' && BigInt(2) + BigInt(3) === BigInt(5)],
    ['DataView.getFloat32', () => typeof DataView.prototype.getFloat32 === 'function'],
    ['Math.imul', () => Math.imul(3, 4) === 12]
  ];
  const lines = ['JavaScript runtime compatibility', ''];
  for (const [name, test] of checks) {
    try { lines.push(name + ': ' + (test() ? 'OK' : 'NOT AVAILABLE')); }
    catch (e) { lines.push(name + ': ERROR (' + String(e?.message || e).slice(0, 100) + ')'); }
  }
  lines.push('', 'Presence checks only; /test runs again.');
  await api.sendMessage({ chat_id: message.chat.id, text: lines.join('\n') });
}
