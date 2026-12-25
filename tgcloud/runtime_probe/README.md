# JavaScript Runtime Probe

Deploy the `tgcloud` directory as a separate Telegram Serverless bot, with its own bot token. Route private messages to `handlers/message.js`. Send `/start` or `/test` to receive the runtime capability report. No database or settings are required.

The report tests built-in JavaScript features, binary arrays, text codecs, Node/browser globals (WebAssembly is not required by the pure JavaScript converter). OK means the small probe passed, not that a complete audio converter will work. NOT AVAILABLE means the check returned false; ERROR includes a short exception message. The probe does not upload files or make external requests other than replying via the Bot API.

In the emulator, run:
```sh
npm run run -- runtime_probe/handlers/message '{"chat":{"id":42,"type":"private"},"text":"/test"}'
```
The emulator runs in Node.js and its results are not evidence of official Telegram runtime support. Test on Telegram for the real result.
