# AudioJS conversion test

This folder contains the AudioJS conversion runner for the emulator's real-file M4A test.

- The AudioJS conversion module is kept at `tgcloud/music_downloader/lib/audiojs/index.js`.
- Its pinned runtime dependencies are declared in `tgcloud/music_downloader/lib/audiojs/package.json` (`@audio/decode` 4.4.0 and `@audio/encode` 1.13.0).
- The workflow installs these packages from npm, then runs `convert.mjs` against the supplied M4A release asset.
- Conversion uses AudioJS directly. No FFmpeg or native binary is used.
- The resulting MP3 is checked for an MPEG audio frame sync and published as an asset in a new GitHub Release.

The converter source mirrors the standalone AudioJS module in [TG-Serverless-Bots](https://github.com/Soebb/TG-Serverless-Bots/tree/main/music-downloader/audio-converter).


The workflow is manual-only (`workflow_dispatch`) so it does not publish a new release on every source change. It fetches the private input asset with the repository-scoped GitHub token.
