# Channel Auto Caption (serverless prototype)

Event handlers for private messages and channel posts. Add the bot as a channel administrator with permission to edit messages. Only channel administrators can change settings.

- /set_cap -1001234567890 Caption
- /set_btn -1001234567890 Button name | https://example.com
- /rmv_cap -1001234567890
- /rmv_btn -1001234567890

Caption placeholders: {filename}, {ext}, {mime_type}, {duration}, {width}, {height}, {artist}, {title}. Supports video, audio and documents. Markdown captions are supported.

Settings use the SDK persistent KV interface. Emulator storage is local SQLite; a durable compatible KV backend is required on a real serverless deployment. Route private messages to handlers/message and channel_post updates to handlers/channel_post. Bot API permissions and update delivery must be verified on Telegram. API errors propagate to the host for retry; no long-running sleep is used.

Run the offline test with npm test. This is a prototype, not a deployed Telegram bot.
