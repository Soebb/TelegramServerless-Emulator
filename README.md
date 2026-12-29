# TelegramServerless-Emulator

Unofficial local test harness inspired by [Telegram Serverless](https://core.telegram.org/bots/serverless/). This is a partial prototype, not an exact implementation or a hosting service. Based on the public documentation; actual platform compatibility requires testing with official access.

## Run

Node.js 22 (current release) required. No npm dependencies.

```sh
npm test
npm run run -- handlers/message '{"chat":{"id":42},"text":"hello"}'
npm run run -- tasks/reminder '{"chatId":42,"text":"hello"}'
npm run run -- tasks:drain
npm run run -- migrate
```

The CLI prints simulated API calls; it does not contact Telegram or require a bot token. Local state is stored in `.tgcloud/emulator.sqlite` (git ignored). Delete that file to reset local state. Tasks are drained explicitly, not by a persistent worker; a drain processes one batch of due tasks, at most once. A failed task is recorded, not retried. GitHub Actions runners are ephemeral unless state is explicitly persisted.

## Implemented

- V8 via Node VM modules; default handlers, tasks and endpoints; relative imports within the project.
- SDK injection: mock `api`, raw SQLite `db` methods (`run`, `get`, `all`, `values`), parameterized `sql` template, basic `kv` and `cache` stores, `tasks.enqueue`.
- SQLite-backed state, TTL, separate KV/cache namespaces, basic conditional writes and counters.
- Initial schema DSL and fluent SQLite query builder: columns, typed values, filters, sorting, counts, insert/update/delete, upsert and returning. Import these from `sdk/db`; this is a subset, not full Drizzle compatibility. Use `npm run run -- migrate` with `tgcloud/schema.js` to create missing tables before running handlers.
- Local task queue with delay, due-time drain and failure recording.
- GitHub Actions unit tests.

## Not implemented yet

- Full SDK compatibility and schema migration diffs. The local `migrate` command only creates missing tables and indexes; it does not alter existing tables or apply destructive changes.
- Distributed consistency, platform quotas and full error semantics (local KV listing and basic BigInt support are available).
- Full platform task limits and endpoint authentication (local cron and worker are available).
- Full HTTP/file transfer compatibility, Bot API validation, platform quotas and full isolation.

The Node VM is **not a security boundary**. Run only trusted bot code. Mock outputs are not proof that a bot will run on Telegram. Test against the official platform when access becomes available.

## HTTP and file transfer (experimental)

- `sdk` exports `fetch`, `InputFile`, `FormData`, and `BotApiError`; `sdk/fetch` exports the HTTP helpers.
- Fetch supports JSON/form/text bodies, multipart uploads, response text/JSON and async byte streaming, with a 30 MiB response limit.
- Bot API supports nested InputFile multipart uploads and getFileContent/getFileStream (20 MiB download limit). Upload limit is 50 MiB; Telegram may impose additional limits.
- Without BOT_TOKEN, API calls are simulated; with BOT_TOKEN, calls go to Telegram. Never commit tokens. Use a test bot: live calls can send real messages.
- This is a local approximation, not the official runtime. File upload uses Node's multipart implementation; it is not guaranteed to be fully streaming. No persistent server or automatic webhook is provided.

Example: `import { fetch, InputFile } from 'sdk';` then `const r = await fetch(url); const bytes = await r.body.bytes();` and `new InputFile(bytes, 'audio.mp3', { type: 'audio/mpeg' })`.

## FloodWait and mock scenarios

`withFloodWait` from `sdk/retry` is an emulator extension, not an official SDK API. It retries only errors with code 429 and a valid retry_after, with bounded retries and wait duration. Use explicitly around safe operations; other errors propagate.

```js
import { withFloodWait } from 'sdk/retry';
await withFloodWait(() => api.sendMessage({ chat_id, text: 'Hello' }));
```

The host-side `src/mock-bot.js` fixture supports deterministic failures and file lookup. Tests cover simulated audio uploads, missing files and retry limits. These are unit scenarios, not full MusicEditorBot or FileSearchBot integration tests. No real Telegram messages are sent by these tests.

## Example bot scenarios

### Synthetic demos

The following two illustrative handlers exercise SQLite and the mock API:

```sh
npm run run -- handlers/music_demo '{"chat_id":1,"file_id":"f","title":"Song","bytes":[1,2]}'
npm run run -- handlers/search_demo '{"file_id":"f","caption":"Song"}'
npm run run -- handlers/search_demo '{"chat_id":1,"query":"Song"}'
```

The music demo stores a title and sends supplied bytes; it does not edit tags. The search demo indexes supplied file IDs and captions, not channel history. These are synthetic examples, not ports of the real bots. With BOT_TOKEN set, sending is live; use only a test bot. Demo tests use an in-memory database and mock API.


### Runtime compatibility: fetch and AudioJS

The sandbox exposes network access through `import { fetch } from 'sdk'` (or `sdk/fetch`), not a global Node.js fetch. The emulator deliberately does not inject global fetch. Its SDK adapter is an approximation, including the 30 MB response cap. See the [official SDK documentation](https://core.telegram.org/bots/serverless/#the-sdk).


## Local SDK and worker extensions

- `kv.list({prefix, limit, cursor})` returns sorted keys and a cursor; `kv.entries` returns key/value pairs. Only KV supports listing. Expired keys are excluded. List defaults to 100 (maximum 1000); entries maximum is 100. Cursors are local to this emulator.
- KV/cache support top-level BigInt values and signed 64-bit counters. Pass `{bigint:true}` to read exact integer values. Ordinary number reads may round large values. Nested BigInt values are not supported. `KvError` and `CacheError` are exported by `sdk`.
- Create a strict JSON `tgcloud.json` in the repository root with a `schedules` object, e.g. `{"schedules":{"daily":{"task":"reminder","cron":"0 6 * * *","input":{"text":"Hello"}}}`. The task must exist under `tgcloud/tasks/`. Five-field cron runs in UTC; supports lists, ranges, steps and month/day names. No catch-up of missed minutes.
- `npm run run -- worker:once` checks schedules and drains due tasks once. `npm run run -- worker` polls until stopped with Ctrl+C. The worker runs on your machine, not on Telegram. Do not use live BOT_TOKEN unless you intend to send real messages. An ephemeral Actions runner is not a permanent worker.
- Optional local `localLimits` in tgcloud.json accepts `maxPending` and `maxInputBytes`; these are emulator settings, not official Telegram quotas. Failed tasks are not retried. A crashed running task or schedule may require manual recovery; do not reset while a worker is active.
- Schedule and task behavior is approximate; no distributed consistency, platform quota enforcement or official runtime compatibility is claimed. See the [official documentation](https://core.telegram.org/bots/serverless/).

### SDK parity audit (official documentation)

The local KV conditional writes and counters use SQLite transactions. Counter updates retain the existing TTL; a new counter's TTL applies only at creation. Key-length errors and invalid-key errors are distinguished. The schedule context includes the task name and scheduled timestamps.

This is not a full implementation of Telegram's infrastructure. Local reads are immediately consistent; the cloud may have delayed reads unless `consistent: true` is requested. The emulator does not reproduce cloud capacity, cache eviction, listing/consistent-read rate limits, service outages, distributed scheduling, or undocumented quota/error details. Local cursor encoding and limit parameter labels are emulator-specific. The cloud's exact limits for these services are not all published. A local pass cannot establish cloud compatibility.

## Experimental capacity limits

Opt in through `tgcloud.json`:

```json
{
  "runtimeLimits": {
    "enabled": true,
    "cpuTimeoutMs": 3000,
    "sqliteBytes": 524288000
  }
}
```

Defaults when enabled: 3000 ms and 500 MiB. SQLite's max_page_count is set for the current connection, including schema and indexes; existing databases larger than the cap are not truncated. This is a local approximation, not a guarantee of Telegram's quota. The VM timeout covers module evaluation and the synchronous part of the handler only. It measures elapsed time, not CPU time, and does not limit asynchronous continuations or host-side work. It is not a security boundary. Do not run untrusted code.

The [October 9 measurements](https://github.com/DaYzTm/telegram-serverless-limits) are observations from one bot. JS heap, ArrayBuffer and concurrent management API limits are not enforced by this implementation. Node's VM does not provide per-context memory quotas; a separate process/isolate would be needed for meaningful memory enforcement. Local tests do not establish platform compatibility.
