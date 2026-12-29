import vm from 'node:vm';
import fs from 'node:fs/promises';
import path from 'node:path';

// Trusted development code only: node:vm is not a security boundary.
export async function invoke(root, name, payload, { update = {}, api = {}, modules = {}, log = console, ctx = {}, cpuTimeoutMs = 0 } = {}) {
  root = path.resolve(root);
  if (name !== 'schema' && name !== 'movie_search/schema' && !/^(?:(?:music_editor|movie_search|music_downloader|channel_auto_caption|runtime_probe)\/)?(handlers|tasks|endpoints)\/[A-Za-z0-9_]+$/.test(name)) throw Error('Invalid entry name');
  const context = vm.createContext({ console: log, TextEncoder, TextDecoder, Uint8Array, URL, WebAssembly: undefined });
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
      ? path.join(root, 'music_downloader', 'lib', 'audiojs', 'converter.js') : file;
    const mod = new vm.SourceTextModule(await fs.readFile(sourceFile, 'utf8'), { context, identifier: file });
    cache.set(file, mod);
    return mod;
  }
  const entry = await load(path.join(root, name + '.js'));
  await entry.link(async (specifier, parent) => {
    if (cache.has(specifier)) return cache.get(specifier);
    if (!specifier.startsWith('.') || !specifier.endsWith('.js')) throw Error('Unsupported import: ' + specifier);
    return load(path.resolve(path.dirname(parent.identifier), specifier));
  });
  const timeout = cpuTimeoutMs ? { timeout: cpuTimeoutMs } : {};
  await entry.evaluate(timeout);
  if (name === 'schema' || name === 'movie_search/schema') return entry.namespace;
  if (typeof entry.namespace.default !== 'function') throw Error('Missing default handler');
  if (!cpuTimeoutMs) return entry.namespace.default(payload, { update, ...ctx });
  // VM timeout covers synchronous execution only, not continuations after await.
  context.__emuCall = entry.namespace.default;
  context.__emuPayload = payload;
  context.__emuContext = { update, ...ctx };
  try {
    return vm.runInContext('__emuCall(__emuPayload, __emuContext)', context, { timeout: cpuTimeoutMs });
  } finally {
    delete context.__emuCall; delete context.__emuPayload; delete context.__emuContext;
  }
}
