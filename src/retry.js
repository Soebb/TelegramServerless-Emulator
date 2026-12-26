// Explicit opt-in: retrying arbitrary API calls can duplicate side effects.
export async function withFloodWait(operation, { maxRetries = 3, maxWaitSeconds = 60, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  if (!Number.isInteger(maxRetries) || maxRetries < 0 || !Number.isFinite(maxWaitSeconds) || maxWaitSeconds < 0) throw new RangeError('Invalid retry limits');
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      const seconds = error?.parameters?.retry_after;
      if (error?.code !== 429 || !Number.isFinite(seconds) || seconds < 0 || seconds > maxWaitSeconds || attempt >= maxRetries) throw error;
      await sleep(seconds * 1000);
    }
  }
}
