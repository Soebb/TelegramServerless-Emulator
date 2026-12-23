import vm from 'node:vm';
import fs from 'node:fs/promises';
import path from 'node:path';

// Development harness for trusted code only; vm is not a security boundary.
export async function invoke(root, name, payload, { update = {}, api = {}, log = console } = {}) {
  root = path.resolve(root);
  const context = vm.createContext({ console: log, TextEncoder, TextDecoder, Uint8Array, URL });
  const cache = new Map();
  const sdk = new vm.SyntheticModule(Object.keys(api), function () {
    for (const [key, value] of Object.entries(api)) this.setExport(key, value);
  }, { context, identifier: 'sdk' });
  cache.set('sdk', sdk);
  async function load(file) {
    if (cache.has(file)) return cache.get(file);
    const rel = path.relative(root, file);
    if (rel.startsWith('..' + path.sep) || rel === '..' || path.isAbsolute(rel)) throw Error('Outside project');
    const mod = new vm.SourceTextModule(await fs.readFile(file, 'utf8'), { context, identifier: file });
    cache.set(file, mod);
    return mod;
  }
  const entry = await load(path.join(root, name + '.js'));
  await entry.link(async (specifier, parent) => {
    if (specifier === 'sdk') return sdk;
    if (!specifier.startsWith('.') || !specifier.endsWith('.js')) throw Error('Unsupported import: ' + specifier);
    return load(path.resolve(path.dirname(parent.identifier), specifier));
  });
  await entry.evaluate();
  if (typeof entry.namespace.default !== 'function') throw Error('Missing default handler');
  return entry.namespace.default(payload, { update });
}
