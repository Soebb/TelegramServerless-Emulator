// Local experiment, not a Telegram measurement or a handler runtime.
import { fork } from 'node:child_process';
const child = process.argv[2] === '--child';
if (child) {
  const start = process.cpuUsage();
  let n = 0;
  while (true) {
    for (let i = 0; i < 100000; i++) n = (n + i) | 0;
    const usage = process.cpuUsage(start);
    if (usage.user + usage.system >= 3000000) {
      process.send?.({ cpuMs: (usage.user + usage.system) / 1000, n });
      break;
    }
  }
  process.disconnect?.();
} else {
  const proc = fork(new URL(import.meta.url), ['--child'], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  const timer = setTimeout(() => { console.error('Wall-clock watchdog expired'); proc.kill(); }, 15000);
  proc.on('message', data => console.log(JSON.stringify({ runtime: 'local child process', ...data })));
  proc.on('exit', code => { clearTimeout(timer); console.log('Exit:', code); });
  proc.on('error', error => { clearTimeout(timer); console.error(error); });
}
