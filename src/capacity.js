// Emulator policy: bound in-flight asynchronous operations, not JS CPU time.
export function concurrencyGate(max = 8) {
  if (!Number.isSafeInteger(max) || max < 1) throw new RangeError('Invalid concurrency limit');
  let active = 0;
  return {
    get active() { return active; },
    async run(fn) {
      if (active >= max) {
        const error = new Error('Concurrent request limit exceeded');
        error.code = 'CONCURRENCY_LIMIT';
        throw error;
      }
      active++;
      try { return await fn(); } finally { active--; }
    }
  };
}

// Wrap only asynchronous API methods; do not wrap file constructors or SDK data.
export function limitApi(api, gate) {
  return new Proxy(api, {
    get(target, key) {
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? (...args) => gate.run(() => value(...args)) : value;
    }
  });
}
