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

### Imported bot scenarios

- **MusicEditorBot** — `tgcloud/music_editor/`: simulated conversation, ID3 editing, cancellation, artwork and recovery tests. See the MusicEditorBot and real MP3 release sections below.
- **Movie Search** — `tgcloud/movie_search/`: mock inline search and historical indexing, including FloodWait and missing messages. See the Movie-Search-bot and Live Channel Index Test sections below.
- **Music Downloader** — `tgcloud/music_downloader/`: SoundCloud MP3/HLS AAC downloads and YouTube direct AAC/M4A downloads, with Telegram title/performer metadata. See the SoundCloud and YouTube release workflows below.

Run `npm test` with Node.js 22 for the automated mock tests. Live workflows are separate from the unit tests and do not establish compatibility with the official Telegram Serverless runtime.

## Imported MusicEditorBot experiment

Copied the JavaScript handler and ID3 library from [MusicEditorBot / telegram-serverless](https://github.com/Soebb/MusicEditorBot/tree/telegram-serverless) into `tgcloud/music_editor/`. This is a snapshot, not an automatic sync. The original repository is unchanged.

`test/music-editor.test.js` exercises the conversation using an in-memory KV store, synthetic MP3 bytes and a mock API, including cancellation and output ID3 header. Run `npm test` with Node 22. This is not a real audio playback or Telegram integration test; artwork and real file downloads still need coverage. The imported handler is intended for mock testing: the default CLI does not supply downloadable fixture files. No live bot token is required for these tests.

### Artwork and recovery tests

`test/music-editor-artwork.test.js` adds synthetic JPEG/PNG artwork replacement and preservation, unchanged audio payload, invalid input rejection, a cover-upload conversation, and retry after a failed download. These tests use mock bytes, not playable audio or actual Telegram files. Run `npm test` (Node 22). The GitHub Actions run for this change is queued; check the Actions tab for its result. The emulator's nested `music_editor/` entry namespace is a test-harness convention, not a Telegram deployment layout.

## Real MP3 test via GitHub Releases

The manual **Edit MP3 and publish release** workflow downloads an MP3 from an existing release, edits ID3 tags using the same library as the imported MusicEditorBot, and publishes `edited.mp3` as a new release asset. It does not use Actions artifacts or the Telegram API.

1. Create a release in this repository with a tag such as `audio-input` and attach your own MP3 as `song.mp3`. Optionally attach a cover as `cover.jpg` or `cover.png`. Use simple ASCII filenames (letters, digits, dots, underscores and hyphens).
2. Open Actions and select **Edit MP3 and publish release**, then **Run workflow**. Select the branch containing the workflow and enter the source tag, asset filename, title and artist. Leave cover_asset blank to preserve existing artwork.
3. After completion, open Releases and download `edited.mp3` from the new `edited-audio-<run-id>-<attempt>` release.

GitHub only exposes manually dispatched workflows once the workflow file exists on the default branch. If it is not visible, merge this branch into the default branch first. The workflow needs contents:write permission; repository or organization policy may restrict it. Only use audio you have permission to upload; release assets are public in public repositories. The script supports MP3 files up to 20 MiB and covers up to 5 MiB. Unsupported ID3 flags or versions are rejected. This tests the tag library, not a live Telegram bot or official serverless runtime.

## Movie-Search-bot integration

Snapshot of [Movie-Search-bot / telegram-serverless](https://github.com/Soebb/Movie-Search-bot/tree/telegram-serverless), under `tgcloud/movie_search/`. The original repository is unchanged. This is the JavaScript serverless implementation, not the Python bot.

- Run `npm test` (Node 22) for the mock inline search smoke test.
- Run `npm run run -- migrate:movie` to create the Movie Search tables in the local SQLite database.
- Invoke handlers using e.g. `npm run run -- movie_search/handlers/inline_query '<JSON>'`.
- Configuration defaults to empty admins and channels in `tgcloud/movie_search/lib/config.js`; indexing channels and admin commands require configuring IDs. The CLI routes Movie Search tasks to the nested project directory. Live Telegram behavior is not verified.
- The smoke test seeds a local media row and checks matching and empty inline results. It does not validate real channel access or official Telegram compatibility.

### Historical indexing simulation

`test/movie-indexing.test.js` uses a temporary copy with test admin/channel IDs, a simulated clock and mock Telegram API. It exercises /index, forwarded channel origin, a 429 retry_after, a missing message, temporary message deletion, task completion and inline search. Run `npm test` on Node 22. Tasks require explicit draining and time advancement in the simulator; no real messages are forwarded. The test does not establish compatibility with the official Telegram runtime.

## Live Channel Index Test

Manual workflow **Live Channel Index Test** runs a bounded Movie Search history scan against the real Telegram Bot API. Use a separate test bot, add it as channel admin and start a private chat with it first. Set repository Actions secret `BOT_TOKEN` to the test bot token. Never put the token in inputs or code.

On the Actions tab select the workflow and enter numeric channel ID (e.g. -100...), your numeric user ID, latest post ID, and maximum number of consecutive recent IDs (1–100, default 10). Forward a channel post to your bot to identify the original post ID; use a post with forwarding enabled. The workflow simulates the initial command and forward origin, then really forwards historical posts to your private chat and deletes the temporary copies. It sends setup messages to that chat. It scans at most the specified number of IDs, skips missing posts and waits on 429. It may take several minutes; timeout is 30 minutes. Use a small range first. The database is in memory and is discarded at the end; no database or token is published. Logs show progress and counts, not media contents. A successful run with zero media does not prove media indexing worked.

The workflow must exist on the default branch to appear in the Actions menu; select the branch containing the code when dispatching. This is a live Bot API test in the emulator, not the official Telegram Serverless runtime. It does not test receiving real updates or persist the index across runs.

## Music Downloader / SoundCloud release

Snapshot of [music-downloader](https://github.com/Soebb/TG-Serverless-Bots/tree/main/music-downloader) under `tgcloud/music_downloader/`. The handler downloads public SoundCloud progressive MP3/HLS AAC streams and YouTube direct AAC audio streams, then sends MP3 or M4A with title and performer metadata. YouTube supports watch, youtu.be, Shorts, embed, live and YouTube Music video URLs when InnerTube returns a direct AAC URL.

- `npm test` includes mocked SoundCloud progressive/HLS and YouTube direct-AAC handler tests.
- Run **SoundCloud Music Download to Release** in Actions, select this branch, and enter a public SoundCloud track URL in `track_url`. The workflow runs the handler on the GitHub runner, captures its simulated sendAudio payload and publishes `track.mp3` or `track.m4a` as a GitHub Release asset. No bot token or Actions artifact is needed. Each run creates a separate release. Use only content you have permission to download.
- The workflow needs contents:write and repository Actions permissions that allow release creation. The workflow must exist on the default branch to appear in the Actions menu.
- SoundCloud may block runner requests or lack a progressive MP3 stream. The resolver accepts HTTPS media URLs on SoundCloud's sndcdn.com and soundcloud.cloud domains. This is a local emulator test, not proof of official Telegram Serverless compatibility. No real Telegram message is sent.


### YouTube release workflow

Run **YouTube Music Download to Release** in Actions, select this branch, and enter a public HTTPS YouTube URL in `track_url` (watch, youtu.be, Shorts, embed, live or YouTube Music video URL). The workflow invokes the same imported message handler, captures its simulated `sendAudio` payload, and publishes `track.m4a` in a separate `youtube-<run-id>-<attempt>` GitHub Release. It does not use Actions artifacts or require a bot token.

The current adapter calls YouTube's InnerTube player endpoint with unauthenticated Android, Web, iOS and TVHTML5 client contexts in sequence, selecting the first client that provides a direct AAC/MP4 URL (highest bitrate within that client). It downloads at most 30 MB. When all clients fail, the error includes each client's playability status and reason. A sign-in / anti-bot response is reported separately as a likely runner IP or reputation restriction; it is not misdiagnosed as a signature-deciphering problem. These client variants are compatibility fallbacks and diagnostics, not a guarantee of access or an authentication/anti-bot bypass. Formats requiring signature deciphering, SABR, cookies/login, age verification or other player challenges remain unsupported. A successful emulator test does not prove compatibility with the official Telegram Serverless runtime.

## SoundCloud diagnostics

When no supported stream is available, the handler reports the available stream protocols and MIME types in its error message. Run SoundCloud Music Download to Release on the `initial-emulator` branch with a public track URL to inspect the result.


### SoundCloud HLS fallback

The downloader prefers progressive MP3. If unavailable, it can assemble unencrypted, finite HLS playlists with fragmented MP4 initialization segments into an M4A file (AAC audio), without FFmpeg. This is not MP3 conversion; ID3 tags and artwork are not embedded in M4A yet. MPEG-TS, encrypted/live HLS and unsupported initialization byte ranges are rejected explicitly. The release workflow publishes track.mp3 or track.m4a according to the stream. Maximum audio size: 30 MiB.


### AudioJS V8 sandbox conversion test

The manual **AudioJS M4A to MP3 V8 sandbox test** workflow reads the prebuilt standalone `tgcloud/music_downloader/lib/audiojs/converter.js` bundle directly from this repository, then evaluates it inside an isolated V8 context. The converter context does not receive Node-only globals such as `process`, `Buffer`, `require`, or filesystem APIs. The workflow does not run `npm install` and does not use FFmpeg. It downloads `track.m4a` from release `soundcloud-51462584750-1`, converts it to MP3, validates an MPEG frame sync, and publishes the MP3 in a new release. This is a closer approximation of Telegram Serverless than running the package directly in Node, but it is still an emulator test—not proof of official runtime compatibility.

### Runtime compatibility: fetch and AudioJS

The sandbox exposes network access through `import { fetch } from 'sdk'` (or `sdk/fetch`), not a global Node.js fetch. The emulator deliberately does not inject global fetch. Its SDK adapter is an approximation, including the 30 MB response cap. See the [official SDK documentation](https://core.telegram.org/bots/serverless/#the-sdk).

The current experimental standalone converter is pure JavaScript (AAC-LC in M4A to MP3), with no WebAssembly or FFmpeg requirement. WebAssembly is deliberately disabled in the emulator VM and the conversion test. The test verifies conversion without WASM, not compatibility with the official Telegram runtime. The live music downloader workflow uses GitHub's Node runtime and is not an official serverless test.


## Live runtime probe (GitHub Actions)

Run **Live Runtime Probe** manually on the `initial-emulator` branch. Add a repository Actions secret named `BOT_TOKEN` containing a dedicated test bot token. The workflow polls Telegram for private /test or /start messages and invokes the runtime_probe handler in the emulator. It stops after 30 minutes or when cancelled. Do not run another poller or webhook for the same bot. No token is committed. This tests the emulator's Node VM, not Telegram's official Serverless runtime. The handler replies to private messages from any user who can contact the bot; use a test bot. GitHub may require the workflow to exist on the default branch before it appears in the Actions UI.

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

`npm run run -- migrate --dry-run` previews changes against the local SQLite database. Code deployment does not migrate the database. Use `migrate` in a terminal to review safe changes together and warnings individually. In CI use `migrate --safe` to apply only safe changes; `--yes` also applies warnings (including drops). Manual and undocumented changes are never applied automatically. `--local` is accepted; this emulator always uses the local schema. For the movie project use `migrate:movie` with the same flags.

- New tables, simple columns and indexes are safe; an index on at least 100,000 rows is locally classified as a warning (heuristic, not a Telegram threshold).
- Mark a table or column with `.deprecated('reason')` to propose a warning drop. Simply removing it from the schema leaves it untouched and reports it as undocumented.
- Type, nullability, default, storage-option and some constraint/index changes require manual review. Back up the database before destructive changes. SQLite limitations can prevent a drop; the transaction then rolls back.
- The planner is a local approximation, not the official CLI. Complex constraints, generated expressions, and all SQLite schema variants are not fully diffed. Inspect the dry-run output and database before applying changes.

Start `npm run run -- worker` to automatically poll due tasks and UTC schedules while the process remains alive. Queue and schedule polling run independently; scheduled runs are serialized. Ctrl+C or SIGTERM stops polling after current work completes. A task is claimed once, with no automatic retry after failure. `worker:once` runs one pass. The worker is local, not a permanent hosted service; closing the process stops it. A crash can leave a running task or schedule requiring manual recovery. No exactly-once delivery or cloud timing guarantees are provided.

Official reference: https://core.telegram.org/bots/serverless/ (Migrations, Background tasks, Schedules, migrate CLI).

## SDK compatibility work

The `full-sdk-compatibility` branch extends the local SDK against the
[official Telegram Serverless reference](https://core.telegram.org/bots/serverless/).
It is not a drop-in replacement for Telegram's hosted runtime.

- `sdk` exports `EndpointError` with `type`, `description` and `parameters` for expected endpoint failures.
- Raw SQL accepts named parameter objects and `db.run` preserves rows from SQL `RETURNING`.
- Table-bound JSON stored in BLOB columns is encoded and decoded; task scheduling accepts Date objects from the sandbox.
- Entry points support additional project namespaces without a hard-coded project list.

Run `npm test` with Node.js 22. The SDK compatibility workflow runs the test suite on pushes to this branch. These are local regression tests, not verification against Telegram's hosted service. Remaining differences include the full V8 isolate behavior, cloud limits and consistency, actual Mini App authentication and hosting, and undocumented SDK edge cases.
