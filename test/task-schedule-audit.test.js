import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {storage} from '../src/storage.js';
import {taskQueue} from '../src/tasks.js';
import {scheduler,cronMatches} from '../src/schedules.js';
test('tasks wait until due, run once, and failures are not retried',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'emu-tasks-'));
 let now=1000000; const s=storage(':memory:',()=>now);
 try {
  await fs.mkdir(path.join(root,'tasks')); await fs.writeFile(path.join(root,'tasks','job.js'),'');
  const q=taskQueue(s.db,root,()=>now);
  await q.enqueue('job',{x:1},{delay:10});
  assert.deepEqual(await q.drain(()=>assert.fail()),[]);
  now+=10000; let calls=0;
  const results=await q.drain(async(entry,input,ctx)=>{calls++;assert.equal(entry,'tasks/job');assert.equal(input.x,1);assert.equal(ctx.task.run_at,1010);throw Error('failure');});
  assert.equal(results[0].status,'failed'); assert.equal(calls,1);
  assert.deepEqual(await q.drain(()=>assert.fail()),[]);
  await assert.rejects(q.enqueue('job',{}, {delay:86401}),e=>e.type==='INVALID_REQUEST');
 } finally{s.close();await fs.rm(root,{recursive:true,force:true});}
});
test('UTC cron, disabled schedules, duplicate ticks and missed minutes',async()=>{
 let now=Date.UTC(2026,0,5,10,0); const s=storage(':memory:');
 try {
  assert.equal(cronMatches('0 10 * JAN MON',now),true);
  assert.equal(cronMatches('*/15 * * * *',now+60000),false);
  const sch=scheduler(s.db,{schedules:{weekly:{task:'job',cron:'0 10 * * MON',input:{x:1}},off:{task:'job',cron:'* * * * *',enabled:false}}},()=>now);
  const calls=[]; const run=async(...args)=>calls.push(args);
  await sch.tick(run); await sch.tick(run);
  assert.equal(calls.length,1);assert.equal(calls[0][2].task.schedule.name,'weekly');
  now+=8*86400000; await sch.tick(run);assert.equal(calls.length,1);
 } finally{s.close();}
});
