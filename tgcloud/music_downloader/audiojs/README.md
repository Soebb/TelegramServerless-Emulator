# AudioJS conversion test

The deployed standalone bundle is at `tgcloud/music_downloader/lib/audiojs/converter.js`. The workflow and VM runner test this exact file, not a separately built copy. The old `audiojs/` directory contains the test notes and legacy Node source runner.

Run [AudioJS M4A to MP3 V8 sandbox test](../../../../.github/workflows/audiojs-m4a-to-mp3.yml) on `initial-emulator`. It downloads `track.m4a` from release `soundcloud-51462584750-1`, evaluates the bundle in an isolated V8 context, and publishes the resulting MP3 as a new release on success. Changes to the deployed bundle also trigger the test.

The VM hides Node-only globals and blocks fetch. WebAssembly and selected web APIs are available. FFmpeg/ffprobe is installed on the runner for input diagnostics only, not exposed to the converter. The converter is tested without npm installation. A successful test does not guarantee compatibility with the official Telegram Serverless runtime.

The Lite bundle is built separately in TG-Serverless-Bots. Its M4A fallback reads non-fragmented AAC sample tables and decodes raw AAC frames when AudioJS automatic M4A detection fails. This fallback does not support ALAC or fragmented MP4, and may retain encoder priming/padding. Copy the new release's converter.js to the deployed path above, then run the test again.
