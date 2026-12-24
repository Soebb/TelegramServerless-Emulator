# AudioJS conversion test

This folder contains the AudioJS conversion test for the Telegram Serverless emulator.

- The prebuilt standalone AudioJS bundle is vendored in `tgcloud/music_downloader/lib/audiojs/bundle-parts/` as 23 base64 text chunks. This avoids requiring the emulator workflow to authenticate against the private source repository.
- The test runner reassembles the bundle outside the sandbox, then evaluates it as an ES module inside an isolated V8 context.
- The converter context is not given Node-only globals such as `process`, `Buffer`, `require`, filesystem APIs, Node timers, or global `fetch`.
- The test uses WebAssembly and selected standard JavaScript/web APIs; it does not install npm packages and does not use FFmpeg.
- The workflow downloads the supplied `track.m4a`, converts it to MP3, validates an MPEG audio frame sync, and publishes the MP3 in a new GitHub Release.

The workflow is a closer approximation of the Telegram Serverless execution model than running the converter directly in Node. However, the emulator still runs on Node's V8 engine and supplies selected web APIs. A successful run is not proof of compatibility with the official Telegram runtime; that requires testing after access to the real platform.
