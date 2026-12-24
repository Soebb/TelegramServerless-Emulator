import vm from 'node:vm';
import { patchAudioJs } from './audiojs-wasm-adapter.js';
import fs from 'node:fs/promises';
import path from 'node:path';

// Trusted development code only: node:vm is not a security boundary.
export async function invoke(root, name, payload, { update = {}, api = {}, modules = {}, log = console, ctx = {} } = {}) {
  root = path.resolve(root);
  if (name !== 'schema' && name !== 'movie_search/schema' && !/^(?:(?:music_editor|movie_search|music_downloader|channel_auto_caption)\/)?(handlers|tasks|endpoints)\/[A-Za-z0-9_]+$/.test(name)) throw Error('Invalid entry name');
  const context = vm.createContext({ console: log, TextEncoder, TextDecoder, Uint8Array, URL });
  const cache = new Map();
  for (const [id, exports] of Object.entries({ sdk: api, ...modules })) {
    cache.set(id, new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
    }, { context, identifier: id }));
  }
  async function load(file) {
    if (cache.has(file)) return cache.get(file);
    const rel = path.relative(root, file);
    if (rel.startsWith('..' + path.sep) || rel === '..' || path.isAbsolute(rel)) throw Error('Outside project');
    const sourceFile = rel === path.join('music_downloader', 'lib', 'audiojs', 'converter.js')
      ? path.join(root, 'music_downloader', 'audiojs', 'converter.js') : file;
    let source = await fs.readFile(sourceFile, 'utf8');
    if (rel === path.join('music_downloader', 'lib', 'audiojs', 'converter.js')) source = patchAudioJs(source);
    const mod = new vm.SourceTextModule(source, { context, identifier: file });
    cache.set(file, mod);
    return mod;
  }
  const entry = await load(path.join(root, name + '.js'));
  await entry.link(async (specifier, parent) => {
    if (cache.has(specifier)) return cache.get(specifier);
    if (!specifier.startsWith('.') || !specifier.endsWith('.js')) throw Error('Unsupported import: ' + specifier);
    return load(path.resolve(path.dirname(parent.identifier), specifier));
  });
  await entry.evaluate();
  if (name === 'schema' || name === 'movie_search/schema') return entry.namespace;
  if (typeof entry.namespace.default !== 'function') throw Error('Missing default handler');
  return entry.namespace.default(payload, { update, ...ctx });
}
