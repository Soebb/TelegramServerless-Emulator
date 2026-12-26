// Host-side development worker; stop with Ctrl+C. Not a hosted service.
import { setTimeout as sleep } from 'node:timers/promises';
export async function worker({drain,schedules,run,interval=1000,signal}) {
  while (!signal?.aborted) {
    await schedules.tick(run);
    await drain();
    try { await sleep(interval,undefined,{signal}); }
    catch(e) { if(e.name==='AbortError') return; throw e; }
  }
}
