# AudioJS conversion test

This folder contains the AudioJS conversion test for the Telegram Serverless emulator.

- The standalone, prebuilt AudioJS bundle is downloaded from the [AudioJS Converter release](https://github.com/Soebb/TG-Serverless-Bots/releases/tag/audiojs-converter-v0.1.0).
- The converter is evaluated as an ES module inside an isolated V8 context.
- The converter context is not given Node-only globals such as `process`, `Buffer`, `require`, or filesystem APIs.
- The test uses WebAssembly and standard JavaScript/web APIs; it does not install npm packages and does not use FFmpeg.
- The resulting MP3 is checked for an MPEG audio frame sync and published as an asset in a new GitHub Release.

The workflow is a closer approximation of the Telegram Serverless execution model than running the converter directly in Node.js. However, the emulator still runs on Node's V8 engine and supplies selected web APIs. A successful run is not proof of compatibility with the official Telegram runtime; that requires testing after access to the real platform.
