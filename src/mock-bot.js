import { BotApiError } from './bot-api.js';
// In-memory test fixture, not a Telegram server. No network calls.
export function mockBot({ files = {}, failures = {}, onCall = () => {} } = {}) {
  const calls = [];
  const queues = Object.fromEntries(Object.entries(failures).map(([k,v]) => [k,[...v]]));
  let id = 0;
  async function call(method, params = {}) {
    calls.push({ method, params }); onCall(method, params);
    const failure = queues[method]?.shift();
    if (failure) throw new BotApiError(method, failure.code || 429, failure.description || 'Too Many Requests', failure.parameters);
    if (method === 'getFile') {
      const file = files[params.file_id];
      if (!file) throw new BotApiError(method, 400, 'Bad Request: file not found');
      return { file_id: params.file_id, ...file };
    }
    if (method === 'sendMediaGroup') return (params.media || []).map(() => ({message_id: ++id, chat:{id:params.chat_id}}));
    return { message_id: ++id, chat:{id:params.chat_id} };
  }
  return { call, calls };
}
