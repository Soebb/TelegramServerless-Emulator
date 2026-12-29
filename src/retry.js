// Explicit opt-in: retrying arbitrary API calls can duplicate side effects.
// Serverless has no timer globals. Never simulate a delay with a busy loop.
export async function withFloodWait(operation, { maxRetries = 3, maxWaitSeconds = 60, sleep } = {}) {
  if (!Number.isInteger(maxRetries) || maxRetries < 0 || !Number.isFinite(maxWaitSeconds) || maxWaitSeconds < 0) throw new RangeError('Invalid retry limits');
  if (sleep !== undefined && typeof sleep !== 'function') throw new TypeError('sleep must be a function');
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      const seconds = error?.parameters?.retry_after;
      if (error?.code !== 429 || !Number.isFinite(seconds) || seconds < 0 || seconds > maxWaitSeconds || attempt >= maxRetries) throw error;
      const wait = sleep ?? (typeof setTimeout === 'function' ? ms => new Promise(resolve => setTimeout(resolve, ms)) : null);
      // Without a host timer, propagate the original 429 so the caller can
      // persist work and schedule a new task using sdk/tasks.
      if (!wait) throw error;
      await wait(seconds * 1000);
    }
  }
}
