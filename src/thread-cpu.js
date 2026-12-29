import { readFileSync, readlinkSync } from 'node:fs';
// Linux procfs reports user + system CPU ticks for the specific worker thread.
export function threadCpuSource() {
  if (process.platform !== 'linux') throw Error('CPU accounting requires Linux procfs');
  const target=readlinkSync('/proc/thread-self');
  if (!/^\d+\/task\/\d+$/.test(target)) throw Error('Unexpected procfs thread path');
  return '/proc/'+target+'/stat';
}
export function cpuTicks(file) {
  const stat=readFileSync(file,'utf8');
  const fields=stat.slice(stat.lastIndexOf(')')+2).trim().split(/\s+/);
  return Number(fields[11])+Number(fields[12]);
}
