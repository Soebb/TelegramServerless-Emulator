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

- Full SDK compatibility and complete schema migration parity. Local migration diffs, dry-run, safety classification and explicit application are implemented; complex constraints, generated expressions and some SQLite schema variants still require manual review.
- Distributed consistency, platform quotas and full error semantics (local KV listing and basic BigInt support are available).
- Full platform task limits and endpoint authentication (local cron and worker are available).
- Full HTTP/file transfer compatibility, complete Bot API validation, platform quotas and full isolation.

The Node VM is **not a security boundary**. Run only trusted bot code. Mock outputs are not proof that a bot will run on Telegram. Test against the official platform when access becomes available.

## HTTP and file transfer (experimental)

- `sdk` exports `fetch`, `InputFile`, `FormData`, and `BotApiError`; `sdk/fetch` exports the HTTP helpers.
- Fetch supports JSON/form/text bodies, multipart uploads, response text/JSON and async byte streaming, with a 30 MiB response limit.
- Bot API supports nested InputFile multipart uploads and getFileContent/getFileStream (20 MiB download limit). Upload limit is 50 MiB; Telegram may impose additional limits.
- Without BOT_TOKEN, API calls are simulated; with BOT_TOKEN, calls go to Telegram. Never commit tokens. Use a test bot: live calls can send real messages.
- This is a local approximation, not the official runtime. File upload uses Node's multipart implementation; it is not guaranteed to be fully streaming. No persistent server or automatic webhook is provided.

Example: `import { fetch, InputFile } from 'sdk';` then `const r = await fetch(url); const bytes = await r.body.bytes();` and `new InputFile(bytes, 'audio.mp3', { type: 'audio/mpeg' })`.

## Bot API request validation

A partial local validator checks required parameters and basic types before mock or live dispatch. Coverage includes common send and edit methods, message batches, chat administration and moderation, bot settings, webhooks, inline and payment queries, and forum topics. It also checks album item types and size, batch message IDs, poll option count, coordinates and edit targets. Additional schemas cover selected Bot API 10.5 settings, gifts, business messages, rich-message envelopes and widget/guest queries. Callback-targeted ephemeral sends can omit chat_id. Reply parameters accept either message_id or ephemeral_message_id; quote fields and disabled inline buttons receive basic validation. Rich-message contents and many newer methods are still not fully validated; unknown methods pass through. Additional checks cover unformatted message/caption lengths, draft IDs, invoice prices and payloads, paid media, pre-checkout errors and inline button actions. Formatted text is not length-checked after parsing. Nested checks cover poll options, command definitions and scopes, keyboard rows, callback data, reply parameters, message entities, media objects (including live photos), and known chat permission fields. Polls accept 1–12 options, matching the current Bot API reference. These checks are not exhaustive: entity semantics, all nested types, text limits after parsing and server-side rules remain Telegram's responsibility. Unknown methods and additional fields pass through. Validation errors have code 400 and identify the field; they are local errors, not Telegram responses.

This is not a complete Bot API schema or a substitute for Telegram's server-side validation. It does not validate every nested object, permission, file ID, length limit or method-specific rule. See the [Bot API reference](https://core.telegram.org/bots/api). Run `npm test` for regression tests.

## Mock scenarios

The host-side `src/mock-bot.js` fixture supports deterministic failures and file lookup. Tests cover simulated audio uploads and missing files. These are unit scenarios, not full bot integration tests. No real Telegram messages are sent by these tests.

## Example bot scenarios

The repository includes example bot scenarios for local testing:

- **MusicEditorBot** — `tgcloud/music_editor/`: simulated conversation, ID3 editing, cancellation, artwork and recovery.
- **Movie Search** — `tgcloud/movie_search/`: mock inline search and historical indexing, including FloodWait and missing messages.
- **Music Downloader** — `tgcloud/music_downloader/`: SoundCloud and YouTube audio download scenarios with Telegram metadata.

These examples are local simulations, not proof of compatibility with the official Telegram Serverless runtime. Run `npm test` with Node.js 22 for the automated mock tests.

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

## Local schema migrations and automatic worker

`npm run run -- migrate --dry-run` previews changes against the local SQLite database. Code deployment does not migrate the database. Use `migrate` in a terminal to review safe changes together and warnings individually. In CI use `migrate --safe` to apply only safe changes; `--yes` also applies warnings (including drops). Manual and undocumented changes are never applied automatically. `--local` is accepted; this emulator always uses the local schema. 

- New tables, simple columns and indexes are safe; an index on at least 100,000 rows is locally classified as a warning (heuristic, not a Telegram threshold).
- Mark a table or column with `.deprecated('reason')` to propose a warning drop. Simply removing it from the schema leaves it untouched and reports it as undocumented.
- Type, nullability, default, storage-option and some constraint/index changes require manual review. Back up the database before destructive changes. SQLite limitations can prevent a drop; the transaction then rolls back.
- The planner is a local approximation, not the official CLI. Complex constraints, generated expressions, and all SQLite schema variants are not fully diffed. Inspect the dry-run output and database before applying changes.

Start `npm run run -- worker` to automatically poll due tasks and UTC schedules while the process remains alive. Queue and schedule polling run independently; scheduled runs are serialized. Ctrl+C or SIGTERM stops polling after current work completes. A task is claimed once, with no automatic retry after failure. `worker:once` runs one pass. The worker is local, not a permanent hosted service; closing the process stops it. A crash can leave a running task or schedule requiring manual recovery. No exactly-once delivery or cloud timing guarantees are provided.

Official reference: https://core.telegram.org/bots/serverless/ (Migrations, Background tasks, Schedules, migrate CLI).

## SDK compatibility work

The current SDK implementation extends the local SDK against the
[official Telegram Serverless reference](https://core.telegram.org/bots/serverless/).
It is not a drop-in replacement for Telegram's hosted runtime.

- `sdk` exports `EndpointError` with `type`, `description` and `parameters` for expected endpoint failures.
- Raw SQL accepts named parameter objects and `db.run` preserves rows from SQL `RETURNING`.
- Table-bound JSON stored in BLOB columns is encoded and decoded; task scheduling accepts Date objects from the sandbox.
- Entry points support additional project namespaces without a hard-coded project list.

Run `npm test` with Node.js 22. The SDK compatibility workflow runs the test suite on pushes to `main`. These are local regression tests, not verification against Telegram's hosted service. Remaining differences include the full V8 isolate behavior, cloud limits and consistency, actual Mini App authentication and hosting, and undocumented SDK edge cases.

## Runtime rules compatibility

The bot code runs inside a V8 context with a deliberately restricted global
environment, in both the normal VM path and the optional standalone worker.
This follows the documented Telegram Serverless runtime rules as closely as
the local Node.js-based emulator can:

- Available globals: `console`, `TextEncoder`, `TextDecoder`, `crypto`
  (Web Crypto: `subtle`, `getRandomValues`, `randomUUID`), `Intl`,
  `WebAssembly`, and standard ECMAScript/V8 built-ins.
- Not exposed as globals: `fetch`, timers (`setTimeout`, `setInterval`,
  `queueMicrotask`), `structuredClone`, `URL`, `URLSearchParams`,
  `atob`/`btoa`, `AbortController`, `Blob`, `Headers`,
  `ReadableStream`, `process`, and `Buffer`.
- Import network access from `sdk`; do not use a global `fetch`.
- Only relative project modules and the supported `sdk` entry points can be
  imported. Dynamic `import()` and Node.js built-ins such as `node:fs` are
  unsupported.

This is a compatibility boundary for bot code, not a security sandbox. The
emulator itself still runs on Node.js and uses Node APIs outside the V8 context.
A local test pass cannot prove exact equivalence with Telegram's hosted isolate.
Run `npm test` to check the global allow/deny rules in both execution modes.

## Experimental capacity limits

Opt in through `tgcloud.json`:

```json
{
  "runtimeLimits": {
    "enabled": true,
    "cpuTimeoutMs": 3000,
    "sqliteBytes": 524288000,
    "concurrentApiRequests": 8,
    "concurrentInvocations": 8
  }
}
```

Defaults when enabled: 3000 ms and 500 MiB. SQLite's max_page_count is set for the current connection, including schema and indexes; existing databases larger than the cap are not truncated. This is a local approximation, not a guarantee of Telegram's quota. The VM timeout covers module evaluation and the synchronous part of the handler only. It measures elapsed time, not CPU time, and does not limit asynchronous continuations or host-side work. It is not a security boundary. Do not run untrusted code.

The optional concurrentApiRequests gate rejects excess in-flight Bot API calls with
`CONCURRENCY_LIMIT` and releases slots on success or failure. It is shared across
handlers in this CLI process, not across processes. This is a local policy, not
a reproduction of Telegram's precise scheduling or error response. It does not
limit arbitrary fetch calls. A separate concurrentInvocations gate bounds CLI run() invocations in the same process (default 8); the CLI is not an incoming HTTP server. Excess invocations are rejected, not queued. The two limits are independent emulator settings.

For a bounded local allocation diagnostic, run
`node scripts/probe-memory.js 16`. This reports Node heap, external and
ArrayBuffer memory before and after touching an allocation (1–256 MiB).
It does not measure Telegram's limits. ArrayBuffer memory is not equivalent to
the JavaScript heap, and a VM context cannot enforce a heap quota.

The [October 9 measurements](https://github.com/DaYzTm/telegram-serverless-limits) are observations from one bot. The default VM mode does not enforce per-context heap or ArrayBuffer quotas. The optional worker mode adds a V8 old-generation limit and cooperative external-memory sampling; neither is a total memory cap. The API concurrency gate is an approximation, not a platform measurement. Local tests do not establish platform compatibility.

## Local CPU and V8 heap experiments

These probes are standalone experiments, not handler enforcement or measurements of Telegram:

```sh
node scripts/probe-cpu.js
node scripts/probe-worker-memory.js 128 160
node scripts/probe-memory.js 16
```

The CPU probe measures process CPU usage (user plus system time) in a child process until approximately 3 seconds. Its 15-second watchdog is wall time. It does not impose a CPU budget on bot handlers.

The worker probe sets V8's maxOldGenerationSizeMb and allocates ordinary JS arrays. The target is a count of chunks, not a precise number of MiB. The worker may exit with an out-of-memory error; this is expected when the limit is reached. The worker limit is not a total process memory limit and does not reliably constrain ArrayBuffer or WebAssembly memory. The separate ArrayBuffer probe reports local memory counters only.

These probes do not change handler execution or establish Telegram's actual limits. The default runtime uses node:vm; its timeout is not a CPU budget. The optional standalone worker described below provides a host bridge and sampled CPU accounting.


## Experimental standalone worker

For an experimental handler using the Bot API bridge (or no SDK), enable:

```json
{
  "runtimeLimits": {
    "enabled": true,
    "standaloneWorker": true,
    "workerHeapMb": 128,
    "workerWallTimeoutMs": 3000
  }
}
```

This opt-in path runs each handler or task in a fresh Node worker with a V8
old-generation limit. It terminates the worker after the wall-clock timeout
(including startup and waiting for I/O). This is **not** a CPU-time budget,
a total memory limit, or a security sandbox. ArrayBuffer and native allocations
are not reliably bounded by the V8 heap limit.

The worker bridges the Bot API, SDK fetch, SQLite, KV, cache and task enqueue;
see the service and streaming notes below. InputFile arguments are supported.
The generic API bridge is intended for ordinary serializable results; do not
use `api.getFileStream` in this mode. Schema migration still uses the normal
runtime. The default execution path is unchanged. Worker tests are included
in `npm test`; they have not been verified against Telegram.

### Standalone worker services and CPU accounting

With `runtimeLimits.enabled` and `runtimeLimits.standaloneWorker` enabled, the worker exposes the Bot API, SDK fetch, SQLite query builder and raw SQL, KV, cache and task enqueue through host-side RPC. Fetch now bridges response chunks on demand; the host adapter retains its 30 MiB response limit. Host-side operations can outlive a terminated worker; this is a development harness, not a security sandbox.

On Linux, `runtimeLimits.cpuTimeoutMs` measures the worker thread's user and system CPU time using procfs, with a 20 ms polling interval and OS clock-tick resolution. This is a sampled CPU budget, not an exact hard limit. It excludes host-side SDK work and worker startup before the baseline. It requires procfs and the `getconf` command; non-Linux platforms explicitly reject CPU accounting. The independent `workerWallTimeoutMs` defaults to 30000 ms in the CLI and also includes I/O and startup. Worker heap limits do not bound total process memory or external ArrayBuffers. Without standaloneWorker, the older VM timeout remains synchronous-only.

### Optional worker external-memory sampling

With `runtimeLimits.enabled` and `standaloneWorker` enabled, set
`workerExternalBytes` to a positive byte count to reject a worker when its
reported Node `process.memoryUsage().external` exceeds that value. Zero (the
default) disables the check. For example, 67108864 is a local 64 MiB budget,
not a verified Telegram limit. External memory includes ArrayBuffer allocations
and Node's own external allocations; it is not the worker's total RSS.

The worker reports at startup, approximately every 20 ms while its event loop
can run, and before returning a result. The host rejects with
`EXTERNAL_MEMORY_LIMIT` and terminates the worker when a report exceeds the
budget. This is cooperative, not a hard memory cap: synchronous code can block
sampling, transient peaks can be missed, and allocations can exhaust the host
before a report. It does not account for host-side SDK allocations or total
process memory. The existing `workerHeapMb` limits V8 old generation separately;
neither setting is a security boundary or an exact Telegram quota.

### Optional local KV and cache capacity

Set separate emulator quotas in `tgcloud.json`:

```json
{"storageLimits":{"kvBytes":1048576,"cacheBytes":1048576}
```

These are local test settings, not published Telegram quotas. Omit a setting
for unlimited capacity. The emulator counts UTF-8 bytes of keys and serialized
values, not SQLite file overhead. Expired entries do not count. A full KV store
rejects new space with `LIMIT_EXCEEDED` (limit: `storage`); existing values can
still be overwritten if the resulting store fits, and keys can be deleted.
Cache evicts least-recently-used entries to make room; reads and writes count
as use. An individual entry larger than the quota is rejected. Eviction order
is local and approximate, not a guarantee of Telegram's implementation.

The official docs describe rate limiting for KV listings and consistent reads
but do not publish exact thresholds. Configure a shared sliding window for
consistent reads and listings with both `kvRateCount` and `kvRateWindowMs`:

```json
{"storageLimits":{"kvRateCount":10,"kvRateWindowMs":1000}}
```

These example values are local policy, not measured Telegram limits. Omit both
to disable rate limiting. Each consistent get/getMany or list/entries call
consumes one slot, shared within a storage instance. A rejected call throws
`RATE_LIMITED` with `parameters.retry_after` in whole seconds. Ordinary reads
and cache operations are unaffected. The limiter is in memory and resets when
the process restarts.

### KV outage simulation

Set `storageLimits.kvUnavailableRequests` to a positive integer in
`tgcloud.json` to fail that many initial KV operations with `UNAVAILABLE`.
The next operation succeeds normally, subject to other limits. The counter
is shared per storage instance and resets on restart. Cache is unaffected.
This is deterministic local fault injection, not a model of Telegram outage
frequency. Rate limiting and outages are disabled by default.

### Worker fetch streaming

In standalone worker mode, response body chunks are requested from the host
as the handler consumes them. `body.bytes()`, `text()` and `json()` still
buffer the full body by design. Breaking an async iteration closes the stream;
remaining streams are closed when the worker exits. The 30 MiB response limit
still applies. This is a local bridge, not a claim of platform equivalence.

### WebAssembly and worker SDK compatibility

Both the normal VM and standalone worker expose the WebAssembly implementation built into their V8 context. This permits loading and instantiating WASM modules (including audio converters); actual Telegram runtime support and limits may differ. The worker also exports `BotApiError` from `sdk/api`, matching the normal runtime. Worker CPU and memory accounting has the limitations described above, particularly for WASM memory.

The automated WebAssembly/SDK test exercises both modes with a minimal module and checks SDK imports; it is not an end-to-end test of a particular bot or audio converter.

### Flood wait and durable retries

The emulator does not provide `sdk/retry` or `withFloodWait` as SDK exports. For Telegram Serverless, prefer a project-local durable outbox over waiting on `setTimeout`: a delayed task runs in a new invocation and cannot resume the current JavaScript stack. This is an application pattern, not an automatic emulator feature.

The [SentinelBotsLabs example](https://github.com/SentinelBotsLabs/telegram-serverless-bot) implements this pattern in [sender.js](https://github.com/SentinelBotsLabs/telegram-serverless-bot/blob/main/tgcloud/lib/outbound/sender.js), [outbox.js](https://github.com/SentinelBotsLabs/telegram-serverless-bot/blob/main/tgcloud/lib/outbound/outbox.js), and [drainOutbox.js](https://github.com/SentinelBotsLabs/telegram-serverless-bot/blob/main/tgcloud/tasks/drainOutbox.js).

1. On a Bot API 429, read `error.parameters.retry_after` (the example checks `error.code`).
2. Persist the method, serializable parameters, due time, attempt count and status in SQLite. Use a unique deduplication key when appropriate.
3. Wake a task with `tasks.enqueue('drainOutbox', {}, { delay: seconds })`. Telegram documents a maximum delay of 24 hours; for longer waits keep the due time in SQLite and use a schedule.
4. The task selects due rows, claims each atomically, sends it, and marks it sent. On another 429, update the due time and enqueue again; bound attempts and handle permanent errors separately.
5. Configure a cron schedule in `tgcloud.jsonc` as a safety net if enqueue fails or a worker stops. The example runs every minute. Keep rows until their outcome is recorded.

For example, the schedule declaration is:

```jsonc
{
  "schedules": {
    "drain-outbox": { "task": "drainOutbox", "cron": "* * * * *" }
  }
}
```

See the linked source for the full schema, rate gate, task and recovery logic. The task name must match the deployed task. Enqueue can fail (including when the per-invocation limit is reached), so persist first and retain the cron fallback. A crash after Telegram accepts a send but before the database records success can still produce duplicates; this is not exactly-once delivery. Do not blindly retry non-idempotent operations or defer time-critical acknowledgments. No existing bot is modified by this documentation example.
