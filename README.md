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
- KV listing, BigInt, distributed consistency, quotas and full error semantics.
- Cron schedules, automatic task worker, full task limits and endpoint authentication.
- HTTP fetch, file transfers, Bot API validation or real Telegram calls, platform quotas and full isolation.

The Node VM is **not a security boundary**. Run only trusted bot code. Mock outputs are not proof that a bot will run on Telegram. Test against the official platform when access becomes available.
