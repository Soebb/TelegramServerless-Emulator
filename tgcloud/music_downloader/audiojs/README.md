# AudioJS conversion test

The deployed standalone bundle is at `tgcloud/music_downloader/lib/audiojs/converter.js`. The workflow and VM runner test this exact file, not a separately built copy. The legacy Node source runner remains in this directory.

## Pure JavaScript converter

The current bundle is an experimental pure JavaScript M4A/AAC-LC to MP3 converter. It does not require WebAssembly (WASM), FFmpeg, npm installation, or Node-only APIs at runtime. Its exported `audioJsCapabilities` declares `wasmRequired: false` and `ffmpegRequired: false`.

The bundle includes an MP4 fallback for non-fragmented AAC sample tables when automatic detection fails. ALAC and fragmented MP4 are not supported by that fallback; encoder priming/padding may remain.

## Testing

Run the [AudioJS M4A to MP3 V8 sandbox test](../../../.github/workflows/audiojs-m4a-to-mp3.yml) on `main`. It downloads `track.m4a` from release `soundcloud-51462584750-1`, evaluates the deployed bundle in an isolated V8 context, and publishes the resulting MP3 as a new release on success. Changes to the deployed bundle also trigger the test.

The VM disables WebAssembly, hides Node-only globals, and blocks network fetch. FFmpeg/ffprobe is installed on the runner for input diagnostics only and is not exposed to the converter. A successful test does not guarantee compatibility with the official Telegram Serverless runtime.

The bundle is built separately in [TG-Serverless-Bots](https://github.com/Soebb/TG-Serverless-Bots/tree/main/music-downloader). The generated output has already been placed at the deployed path above. If the converter source changes, rebuild it and replace the deployed bundle, then rerun the test.
