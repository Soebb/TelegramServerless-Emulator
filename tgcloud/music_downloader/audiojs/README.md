# AudioJS conversion test

This folder contains the AudioJS conversion test for the Telegram Serverless emulator.

- The single prebuilt, standalone AudioJS ES module is stored at `tgcloud/music_downloader/audiojs/converter.js`.
- The test runner reads that file directly and evaluates it as an ES module inside an isolated V8 context. No Base64 chunk reconstruction or external module imports are needed.
- The converter context is not given Node-only globals such as `process`, `Buffer`, `require`, filesystem APIs, or Node timers. The selected web APIs required by AudioJS, including `fetch`, are supplied.
- The test does not install npm packages and does not use FFmpeg.
- The workflow downloads the supplied `track.m4a`, converts it to MP3, validates an MPEG audio frame sync, and publishes the MP3 in a new GitHub Release.

The workflow is a closer approximation of the Telegram Serverless execution model than running the converter directly in Node. However, the emulator still runs on Node's V8 engine and supplies selected web APIs. A successful run is not proof of compatibility with the official Telegram runtime; that requires testing after access to the real platform.
