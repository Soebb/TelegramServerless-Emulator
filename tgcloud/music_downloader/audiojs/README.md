# AudioJS conversion test

This folder contains the AudioJS runner used by the emulator's real-file conversion workflow.

- The workflow downloads the standalone ESM bundle from [TG-Serverless-Bots AudioJS Converter v0.1.0](https://github.com/Soebb/TG-Serverless-Bots/releases/tag/audiojs-converter-v0.1.0) into `tgcloud/music_downloader/lib/audiojs/converter.js`.
- `convert.mjs` calls `convertToMp3()` directly. No FFmpeg or native binary is used.
- The current workflow test input is the M4A release asset supplied for this test.
- The output is validated as an MP3 MPEG audio stream and published as an asset in a new GitHub Release.

The generated bundle is fetched at workflow runtime rather than checked into this repository, keeping the emulator's source tree small and retaining the exact published converter build.
