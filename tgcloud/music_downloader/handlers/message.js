import { api } from 'sdk';
import { inspectSource } from '../lib/source-probe.js';

export default async function (message) {
  if (!message?.chat?.id || !message.text) return;
  const chat_id = message.chat.id;
  const input = message.text.trim();
  const command = input.split(/\s+/)[0].split('@')[0];
  if (command === '/probe') {
    const features = ['WebAssembly', 'Worker', 'TextEncoder', 'TextDecoder', 'Uint8Array', 'URL', 'ReadableStream', 'Buffer', 'process'];
    await api.sendMessage({ chat_id, text: 'Runtime capability probe (not a codec test):\n' + features.map(n => n + ': ' + typeof globalThis[n]).join('\n') });
    return;
  }
  const source = await inspectSource(input);
  if (source) {
    await api.sendMessage({ chat_id, text: source });
    return;
  }
  await api.sendMessage({ chat_id, text: 'Music Downloader prototype. Send a YouTube or SoundCloud track URL to test metadata access. /probe checks runtime capabilities. Audio downloading and conversion are not yet available.' });
}
