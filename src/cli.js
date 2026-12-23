import { invoke } from './runtime.js';
const [name = 'handlers/message', json = '{}'] = process.argv.slice(2);
const api = new Proxy({}, { get: (_, method) => async (params) => {
  console.log(JSON.stringify({ method, params }));
  return { message_id: 1, chat: { id: params?.chat_id } };
}});
const payload = JSON.parse(json);
await invoke('tgcloud', name, payload, { api: { api }, update: { [name.split('/').pop()]: payload } });
