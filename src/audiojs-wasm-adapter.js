// Build-time adapter for the bundled AudioJS converter. The bundle embeds WASM
// as data URIs; instantiate those bytes directly instead of using global fetch.
export function patchAudioJs(source) {
  const start = source.indexOf('  "string" != typeof A2 || WebAssembly.instantiateStreaming || (A2 =');
  const end = source.indexOf(', w22 = _object_spread_props', start);
  if (start < 0 || end < 0) throw Error('AudioJS WASM loader changed; review adapter');
  const loader = `  // Embedded WASM only; no network or global fetch required.
  if (typeof A2 === "string") {
    const match = /^data:application\\/(?:octet-stream|wasm);base64,([A-Za-z0-9+/=]+)$/.exec(A2);
    if (!match) throw Error("Passed non-data URI");
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const data = match[1];
    const out = new Uint8Array(Math.floor(data.replace(/=+$/, "").length * 6 / 8));
    let bits = 0, acc = 0, pos = 0;
    for (const ch of data) {
      if (ch === "=") break;
      acc = (acc << 6) | alphabet.indexOf(ch);
      bits += 6;
      if (bits >= 8) { bits -= 8; out[pos++] = (acc >> bits) & 255; }
    }
    A2 = out;
  }
  let D22 = await WebAssembly.instantiate(A2, g22)`;
  return source.slice(0, start) + loader + source.slice(end);
}
