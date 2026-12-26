import { invoke } from '../src/runtime.js';
import { botApi } from '../src/bot-api.js';
import { InputFile, createFetch } from '../src/http.js';

const token = process.env.BOT_TOKEN;
const admin = process.env.ADMIN_ID;
const minutes = Number(process.env.MINUTES || 10);
if (!token || !/^\d+$/.test(admin || '')) throw Error('Set BOT_TOKEN and numeric ADMIN_ID');
if (!Number.isInteger(minutes) || minutes < 1 || minutes > 15) throw Error('Duration must be 1–15 minutes');
const api = botApi({ token });
const redact = e => String(e?.description || e?.message || e).replaceAll(token, '[redacted]');
const sdk = { api, InputFile, fetch: createFetch() };
try {
  const me = await api.getMe({});
  const hook = await api.getWebhookInfo({});
  if (hook.url) throw Error('Webhook active. Use a separate test bot; polling cannot run with a webhook.');
  console.log('Live music downloader test started for @' + me.username + '. Send a YouTube or SoundCloud link in private. Duration: ' + minutes + ' minutes.');
  const deadline = Date.now() + minutes * 60000;
  let offset;
  while (Date.now() < deadline) {
    const updates = await api.getUpdates({ ...(offset === undefined ? {} : { offset }), timeout: 10, allowed_updates: ['message'] });
    for (const update of updates) {
      const m = update.message;
      if (m?.chat?.type === 'private' && String(m.from?.id) === admin && m.text) {
        try {
          await invoke('tgcloud', 'music_downloader/handlers/message', m, { api: sdk, update });
          console.log('Handled message ' + m.message_id);
        } catch (e) { console.error('Handler failed: ' + redact(e)); }
      }
      offset = update.update_id + 1;
    }
  }
  console.log('Live test finished.');
} catch (e) {
  console.error('Live test failed: ' + redact(e));
  process.exitCode = 1;
}
