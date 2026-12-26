import { invoke } from './runtime.js';
import { botApi } from './bot-api.js';

if (!process.env.BOT_TOKEN) throw new Error('BOT_TOKEN secret is required');
const api = botApi({ token: process.env.BOT_TOKEN });
const me = await api.getMe({});
const info = await api.getWebhookInfo({});
if (info.url) throw new Error('This bot has a webhook. Use a separate test bot without a webhook.');
console.log('Polling runtime probe for @' + me.username + ' (stop workflow to end).');
let offset;
for (;;) {
  const updates = await api.getUpdates({ offset, timeout: 25, allowed_updates: ['message'] });
  for (const update of updates) {
    offset = update.update_id + 1;
    const message = update.message;
    if (!message) continue;
    try {
      await invoke('tgcloud', 'runtime_probe/handlers/message', message, { api: { api }, update: { message } });
    } catch (error) {
      console.error('Probe handler failed:', error.name);
    }
  }
}
