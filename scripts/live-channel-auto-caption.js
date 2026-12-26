import { invoke } from '../src/runtime.js';
import { storage } from '../src/storage.js';
import { botApi } from '../src/bot-api.js';

const token = process.env.BOT_TOKEN;
let channel = process.env.CHANNEL_ID;
const admin = process.env.ADMIN_ID;
if (!token || !channel || !/^\d+$/.test(admin || '')) throw Error('Set BOT_TOKEN, CHANNEL_ID and ADMIN_ID');
const minutes = Number(process.env.MINUTES || 5);
if (!Number.isInteger(minutes) || minutes < 1 || minutes > 15) throw Error('Duration must be 1–15 minutes');
const s = storage(':memory:');
const rawApi = botApi({ token });
// Retry transient transport errors, without retrying Telegram API errors.
const api = new Proxy(rawApi, {
  get(target, method) {
    const fn = target[method];
    if (typeof fn !== 'function') return fn;
    return async (...args) => {
      for (let attempt = 0; ; attempt++) {
        try { return await fn(...args); }
        catch (e) {
          if (e?.name !== 'TypeError' || !String(e.message).includes('fetch failed') || attempt >= 4) throw e;
          console.warn('Network error in ' + String(method) + '; retry ' + (attempt + 1));
          await new Promise(resolve => setTimeout(resolve, Math.min(8000, 1000 * 2 ** attempt)));
        }
      }
    };
  }
});
const sdk = { api, kv: s.kv };
const run = (entry, payload, update) => invoke('tgcloud', 'channel_auto_caption/handlers/' + entry, payload, { api: sdk, update });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  if (/^@[A-Za-z0-9_]{5,32}$/.test(channel)) {
    const chat = await api.getChat({chat_id: channel});
    if (chat.type !== 'channel') throw Error('Username is not a channel');
    channel = String(chat.id);
  }
  if (!/^-100\d+$/.test(channel)) throw Error('Invalid channel ID or username');
  const me = await api.getMe({});
  const hook = await api.getWebhookInfo({});
  if (hook.url) throw Error('Webhook is active. Use a separate test bot; polling cannot run with a webhook.');
  const member = await api.getChatMember({chat_id: Number(channel), user_id: me.id});
  if (member.status !== 'administrator' || !member.can_edit_messages) throw Error('Bot must be channel admin with Edit Messages permission');
  const owner = await api.getChatMember({chat_id: Number(channel), user_id: Number(admin)});
  if (!['administrator','creator'].includes(owner.status)) throw Error('ADMIN_ID must be a channel administrator');
  console.log('Live test started for @' + me.username + '. Send /start and commands in private, then publish a new channel media post. Duration: ' + minutes + ' minutes.');
  const deadline = Date.now() + minutes * 60000;
  let offset;
  while (Date.now() < deadline) {
    const updates = await api.getUpdates({ ...(offset === undefined ? {} : {offset}), timeout: 10, allowed_updates: ['message','channel_post'] });
    for (const update of updates) {
      try {
      if (update.message?.chat?.type === 'private' && String(update.message.from?.id) === admin) {
        await run('message', update.message, update);
        console.log('Handled private command');
      } else if (update.channel_post && String(update.channel_post.chat?.id) === channel) {
        await run('channel_post', update.channel_post, update);
        console.log('Handled channel post ' + update.channel_post.message_id);
      }
      } catch (e) {
        console.error('Update ' + update.update_id + ' failed: ' + String(e.description || e.message || e).replaceAll(token, '[redacted]'));
      }
      offset = update.update_id + 1;
    }
  }
  console.log('Test finished. Settings were temporary and are discarded.');
} catch (e) {
  console.error('Live test failed: ' + String(e.description || e.message || e).replaceAll(token, '[redacted]'));
  process.exitCode = 1;
} finally { s.close(); }
