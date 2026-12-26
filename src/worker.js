// Host-side automatic worker. Keep this process running for delayed tasks.
import { setTimeout as sleep } from 'node:timers/promises';
export async function worker({drain,schedules,run,interval=1000,signal,onError=console.error}) {
  if(!Number.isFinite(interval)||interval<1) throw Error('Invalid worker interval');
  // Independent loops: a slow scheduled task must not block queued work.
  // Each loop waits for its own previous pass, preventing overlapping ticks.
  async function loop(fn) {
    while(!signal?.aborted) {
      try { await fn(); } catch(e) { onError(e); }
      if(signal?.aborted) break;
      try { await sleep(interval,undefined,{signal}); }
      catch(e) { if(e.name==='AbortError') break; throw e; }
    }
  }
  await Promise.all([loop(()=>schedules.tick(run)),loop(drain)]);
}
