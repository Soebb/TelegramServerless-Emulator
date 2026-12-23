import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { invoke } from '../src/runtime.js';
import { storage } from '../src/storage.js';
import { taskQueue } from '../src/tasks.js';
import { botApi } from '../src/bot-api.js';
import * as query from '../src/query.js';

const { BOT_TOKEN, CHANNEL_ID, ADMIN_ID, LAST_MESSAGE_ID, MAX_MESSAGES } = process.env;
if (!BOT_TOKEN) throw new Error('BOT_TOKEN secret is required');
if (!/^-100\d+$/.test(CHANNEL_ID || '') || !/^\d+$/.test(ADMIN_ID || '')) throw new Error('Invalid channel or admin ID');
const last = Number(LAST_MESSAGE_ID), max = Number(MAX_MESSAGES);
if (!Number.isSafeInteger(last) || last < 1 || !Number.isInteger(max) || max < 1 || max > 100) throw new Error('Invalid message range');
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'live-index-'));
const s = storage(':memory:');
const admin = String(ADMIN_ID);
const api = botApi({ token: BOT_TOKEN });
const tasks = taskQueue(s.db, root, () => Date.now(), 'movie_search');
const sdk = { api, tasks, db: query.queryDb(s.db) };
const modules = { 'sdk/db': Object.fromEntries(Object.entries(query).filter(([k]) => !['queryDb','migrate'].includes(k))) };
const run = (entry, payload) => invoke(root, 'movie_search/' + entry, payload, { api: sdk, modules });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  await fs.cp('tgcloud/movie_search', path.join(root, 'movie_search'), { recursive: true });
  await fs.writeFile(path.join(root, 'movie_search/lib/config.js'), 'export const config = ' + JSON.stringify({
    admins: [admin], channels: [CHANNEL_ID], authChannel: null, authUsers: [], searchCaptions: true, cacheTime: 300, startMessage: 'Test'
  }) + ';');
  const schema = await run('schema', {});
  for (const t of Object.values(schema)) if (t?._cols && t?._name) query.migrate(s.db, t);
  const msg = { chat: { id: admin, type: 'private' }, from: { id: admin } };
  // This is a synthetic forward origin; the actual history requests use the live Bot API.
  await run('handlers/message', { ...msg, text: '/index' });
  await run('handlers/message', { ...msg, forward_origin: { type: 'channel', chat: { id: CHANNEL_ID }, message_id: last } });
  const read = () => {
    const row = s.db.prepare('SELECT state FROM index_jobs WHERE admin_id=?').get(admin);
    return row ? JSON.parse(row.state) : null;
  };
  let job = read();
  if (job?.status !== 'running') throw new Error('Could not start indexing');
  job.cursor = Math.max(1, last - max + 1);
  s.db.prepare('UPDATE index_jobs SET state=? WHERE admin_id=?').run(JSON.stringify(job), admin);
  console.log('Scanning at most ' + max + ' recent message IDs.');
  const deadline = Date.now() + 25 * 60 * 1000;
  let previous = '';
  while (Date.now() < deadline) {
    await tasks.drain((entry, payload) => invoke(root, entry, payload, { api: sdk, modules }));
    job = read();
    const progress = JSON.stringify({ status: job?.status, cursor: job?.cursor, saved: job?.saved, skipped: job?.skipped });
    if (progress !== previous) { console.log(progress); previous = progress; }
    if (job?.status === 'done') break;
    if (job?.status !== 'running') throw new Error('Index failed: ' + (job?.error || job?.status || 'unknown'));
    await sleep(1000);
  }
  if (job?.status !== 'done') throw new Error('Time limit reached; test incomplete');
  const count = s.db.prepare('SELECT count(*) n FROM media').get().n;
  console.log('Live index completed. Media rows: ' + count);
  console.log('Database is temporary and is not published.');
} catch (e) {
  // Avoid printing request URLs or tokens.
  const message = String(e.description || e.message || e).replaceAll(BOT_TOKEN, '[redacted]');
  console.error('Live index test failed: ' + message);
  process.exitCode = 1;
} finally {
  s.close();
  await fs.rm(root, { recursive: true, force: true });
}
