// Local UTC cron scheduler. Five fields; no macros or seconds.
const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const days=['SUN','MON','TUE','WED','THU','FRI','SAT'];
function field(text,min,max,names=[],offset=0) {
  const values=new Set();
  const number=s=>{ const i=names.indexOf(s.toUpperCase()); const n=i>=0?i+offset:Number(s); if(!/^[0-9]+$/.test(s)&&i<0 || !Number.isInteger(n)||n<min||n>max) throw Error('Invalid cron field: '+text); return n; };
  for(const part of text.split(',')) {
    const [range,stepText,...extra]=part.split('/'); const step=stepText===undefined?1:Number(stepText);
    if(extra.length || !Number.isInteger(step)||step<1 || (stepText!==undefined&&!/^\d+$/.test(stepText))) throw Error('Invalid cron step');
    const parts=range.split('-'); if(parts.length>2) throw Error('Invalid cron range');
    const a=range==='*'?min:number(parts[0]), b=range==='*'?max:parts.length===2?number(parts[1]):stepText!==undefined?max:a;
    if(a>b) throw Error('Invalid cron range');
    for(let n=a;n<=b;n+=step) values.add(n);
  }
  return values;
}
export function cronMatches(expression,date) {
  const f=String(expression).trim().split(/\s+/); if(f.length!==5) throw Error('Expected five cron fields');
  const sets=[field(f[0],0,59),field(f[1],0,23),field(f[2],1,31),field(f[3],1,12,months,1),field(f[4],0,7,days,0)];
  const d=new Date(date); if(!Number.isFinite(d.getTime())) throw Error('Invalid date');
  const dom=sets[2].has(d.getUTCDate()), dow=sets[4].has(d.getUTCDay())||(d.getUTCDay()===0&&sets[4].has(7));
  const day=f[2]==='*'?dow:f[4]==='*'?dom:dom||dow;
  return sets[0].has(d.getUTCMinutes())&&sets[1].has(d.getUTCHours())&&sets[3].has(d.getUTCMonth()+1)&&day;
}
// Tick only the current minute; no catch-up. Persistent claims prevent duplicate ticks.
export function scheduler(db,config={},clock=()=>Date.now()) {
  db.exec('CREATE TABLE IF NOT EXISTS _emu_schedule (name TEXT PRIMARY KEY, minute INTEGER NOT NULL, running INTEGER NOT NULL DEFAULT 0)');
  let ticking=Promise.resolve();
  return {
    async tick(run) {
      const current=ticking.then(()=>this.runTick(run));
      ticking=current.catch(()=>{});
      return current;
    },
    async runTick(run) {
      const minute=Math.floor(clock()/60000)*60, results=[];
      for(const [name,s] of Object.entries(config.schedules??{})) {
        if(!/^[A-Za-z0-9_-]+$/.test(name)||!s||typeof s.task!=='string'||!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s.task)) throw Error('Invalid schedule: '+name);
        const matches=cronMatches(s.cron,minute*1000);
        if(s.enabled===false||!matches) continue;
        const claim=db.prepare('INSERT INTO _emu_schedule(name,minute,running) VALUES(?,?,1) ON CONFLICT(name) DO UPDATE SET minute=excluded.minute,running=1 WHERE _emu_schedule.minute<excluded.minute AND _emu_schedule.running=0').run(name,minute);
        if(!claim.changes) continue;
        try { await run('tasks/'+s.task,s.input??{},{task:{name:s.task,enqueued_at:minute,run_at:minute,schedule:{name,time:minute}}}); results.push({name,status:'done'}); }
        catch(e) { results.push({name,status:'failed',error:String(e)}); }
        finally { db.prepare('UPDATE _emu_schedule SET running=0 WHERE name=?').run(name); }
      }
      return results;
    },
    // Manual recovery after an interrupted process; never run while a worker is active.
    resetRunning() { return db.prepare('UPDATE _emu_schedule SET running=0 WHERE running=1').run().changes; }
  };
}
