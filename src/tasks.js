// Deterministic local queue: explicitly drain due tasks; no automatic retries.
import fs from 'node:fs/promises';
import path from 'node:path';
export class TaskError extends Error {
  constructor(type, description) { super(description); this.type=type; this.description=description; this.parameters={}; }
}
export function taskQueue(db, root, clock = () => Date.now(), namespace = '') {
  return {
    async enqueue(name, input={}, opts={}) {
      if (typeof name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new TaskError('INVALID_TASK','Invalid task name');
      try { await fs.access(path.join(root,namespace,'tasks',name+'.js')); } catch { throw new TaskError('TASK_NOT_FOUND','Task not found'); }
      const now=Math.floor(clock()/1000);
      const at=opts.at instanceof Date ? Math.floor(opts.at.getTime()/1000) : opts.at;
      const due=at ?? now+(opts.delay ?? 0);
      if (!Number.isFinite(due) || due < now || due > now+86400) throw new TaskError('INVALID_REQUEST','Task must be within 24 hours');
      db.prepare('INSERT INTO _emu_tasks(name,input,enqueued,due) VALUES(?,?,?,?)').run(namespace ? namespace+'/'+name : name,JSON.stringify(input),now,Math.floor(due));
    },
    async drain(run, { limit=100 }={}) {
      const rows=db.prepare("SELECT * FROM _emu_tasks WHERE status='pending' AND due<=? ORDER BY due,id LIMIT ?").all(Math.floor(clock()/1000),limit);
      const results=[];
      for (const row of rows) {
        const claimed=db.prepare("UPDATE _emu_tasks SET status='running' WHERE id=? AND status='pending'").run(row.id);
        if (!claimed.changes) continue;
        try {
          const parts=row.name.split('/');
          const entry=parts.length===2 ? parts[0]+'/tasks/'+parts[1] : 'tasks/'+row.name;
          await run(entry,JSON.parse(row.input),{task:{name:parts.at(-1),enqueued_at:row.enqueued,run_at:row.due}});
          db.prepare("UPDATE _emu_tasks SET status='done' WHERE id=?").run(row.id);
          results.push({name:row.name,status:'done'});
        } catch(e) {
          db.prepare("UPDATE _emu_tasks SET status='failed',error=? WHERE id=?").run(String(e),row.id);
          results.push({name:row.name,status:'failed',error:String(e)});
        }
      }
      return results;
    }
  };
}
