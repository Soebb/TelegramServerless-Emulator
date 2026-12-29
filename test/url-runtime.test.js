import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUrl } from '../tgcloud/lib/url.js';

test('parses absolute HTTPS URLs and query parameters without URL globals', () => {
  const url = parseUrl('https://www.youtube.com/watch?v=abcdefghijk&feature=share');
  assert.equal(url.protocol, 'https:');
  assert.equal(url.hostname, 'www.youtube.com');
  assert.equal(url.pathname, '/watch');
  assert.equal(url.searchParams.get('v'), 'abcdefghijk');
});

test('sets query parameters and resolves relative HLS URLs', () => {
  const endpoint = parseUrl('https://api-v2.soundcloud.com/resolve?url=x');
  endpoint.searchParams.set('client_id', 'abc123');
  assert.equal(endpoint.toString(), 'https://api-v2.soundcloud.com/resolve?url=x&client_id=abc123');
  assert.equal(parseUrl('../audio/segment.m4s', 'https://cdn.example/path/master.m3u8').toString(),
    'https://cdn.example/audio/segment.m4s');
});

test('rejects credentials and unsupported relative URLs', () => {
  assert.throws(() => parseUrl('https://user:pass@example.com/'));
  assert.throws(() => parseUrl('/relative/path'));
});
