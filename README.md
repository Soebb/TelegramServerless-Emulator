# TelegramServerless-Emulator

Unofficial development harness inspired by [Telegram Serverless](https://core.telegram.org/bots/serverless/). This is an early prototype, not an exact implementation or a hosting service.

## Run

Requires Node.js 22. No npm dependencies.

```sh
npm test
npm run run -- handlers/message '{"chat":{"id":42},"text":"hello"}'
```

The CLI prints simulated API calls; it does not contact Telegram or require a bot token.

## Implemented

- Load JavaScript ES modules from `tgcloud/` using V8's Node VM module API.
- Invoke a default handler with a payload and `ctx.update`.
- Inject a mock `sdk` module; the example implements `api.sendMessage`.
- Resolve relative imports with explicit .js extensions; reject other imports.
- GitHub Actions runs the unit tests on pushes, pull requests and manual dispatch.

## Not implemented yet

- Full SDK and its submodules, database DSL / SQLite, migrations, KV and cache.
- Background tasks, schedules, endpoints, file transfer and network fetch.
- Telegram API validation, real Telegram calls, quotas and platform-specific limits.
- Full isolation, timing and runtime compatibility with Telegram.

The Node VM is **not a security boundary**. Run only trusted bot code. Mock outputs are not proof that a bot will run on Telegram; test against the official platform when access becomes available.
