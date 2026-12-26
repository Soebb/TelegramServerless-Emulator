# Channel Auto Caption (serverless prototype)

Event handlers for private messages and channel posts. Add the bot as a channel administrator with permission to edit messages. Only channel administrators can change settings.

- /set_cap -1001234567890 Caption
- /set_btn -1001234567890 Button name | https://example.com
- /rmv_cap -1001234567890
- /rmv_btn -1001234567890

Caption placeholders: {filename}, {ext}, {mime_type}, {duration}, {width}, {height}, {artist}, {title}. Supports photos, video, audio and documents. For photos, width and height come from the largest available photo size; filename, extension, MIME type and audio metadata are unavailable and resolve to empty strings. Markdown captions are supported.

Settings use the SDK persistent KV interface. Emulator storage is local SQLite; a durable compatible KV backend is required on a real serverless deployment. Route private messages to handlers/message and channel_post updates to handlers/channel_post. Bot API permissions and update delivery must be verified on Telegram. API errors propagate to the host for retry; no long-running sleep is used.

Run the offline test with npm test. This is a prototype, not a deployed Telegram bot.

## Live Bot API test

Use a dedicated test bot and channel. Add the bot as channel administrator with Edit Messages permission. Your own account must also be a channel administrator. Start a private chat with the bot. Set the repository Actions secret BOT_TOKEN to its token (never put it in workflow inputs).

Run **Live Channel Auto Caption Test** in Actions on the initial-emulator branch. Enter channel_id (numeric -100...), admin_id (your numeric user ID), and minutes (1–15, default 5). While the job is running, send /start, then /set_cap -1001234567890 Hello {filename} and /set_btn -1001234567890 Visit | https://example.com in the bot's private chat, replacing the ID. Publish a new photo, audio, video or document in the channel and inspect the edited caption and button. Remove settings with /rmv_cap and /rmv_btn followed by the channel ID.

This polls real updates during the job only; settings are in memory and disappear at the end. Use a dedicated bot without a webhook or another poller: polling consumes pending updates. No webhook is removed automatically. The job checks bot permissions and the admin ID before polling. A successful job alone does not prove a post was edited; check the channel and logs. If the workflow is not visible, it must first exist on the repository default branch. This is a live Bot API test in the emulator, not the official Telegram Serverless runtime.

## Channel usernames

Both private commands and the live workflow accept a public channel username (e.g. @MyChannel) or a numeric -100... ID. The bot resolves usernames using getChat and stores settings under the numeric ID. Use the @ prefix; private channels without usernames still require numeric IDs. The bot must have access to the channel and the caller must be an administrator.
