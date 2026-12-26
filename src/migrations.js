// Local migration planner. Deploying code never calls this module.
import { DatabaseSync } from 'node:sqlite';
import { migrate as create } from './query.js';
const q=s=>'"'+String(s).replaceAll('"','""')+'"';
const columns=(db,n)=>db.prepare('PRAGMA table_xinfo('+q(n)+')').all();
const tables=db=>db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
const indexes=(db,n)=>db.prepare("SELECT name,sql FROM sqlite_master WHERE type='index' AND tbl_name=? AND sql IS NOT NULL").all(n);
const norm=s=>String(s??'').replace(/\s+/g,' ').trim();
const columnShape=c=>JSON.stringify([c.type.toUpperCase(),c.notnull,c.pk,norm(c.dflt_value),c.hidden]);
export function planMigrations(db,schema) {
  const desired=new DatabaseSync(':memory:'), changes=[];
  const add=(status,object,reason,sql)=>changes.push({status,object,reason,...(sql?{sql}:{})});
  try {
    const ts=Object.values(schema).filter(t=>t?._cols&&t?._name);
    for(const t of ts) if(!t._deprecated) create(desired,t);
    const live=new Map(tables(db).map(t=>[t.name,t]));
    const wanted=new Map(ts.map(t=>[t._name,t]));
    for(const t of ts) {
      const n=t._name, old=live.get(n);
      if(t._deprecated) {if(old)add('warning',n,'Deprecated table: '+t._deprecated,'DROP TABLE '+q(n));continue;}
      if(!old) {
        const sql=desired.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(n).sql;
        add('safe',n,'Create table',sql);
        for(const i of indexes(desired,n)) add('safe',i.name,'Create index',i.sql);
        continue;
      }
      const actual=new Map(columns(db,n).map(c=>[c.name,c]));
      const target=new Map(columns(desired,n).map(c=>[c.name,c]));
      for(const c of Object.values(t._cols)) {
        const a=actual.get(c.name), d=target.get(c.name), label=n+'.'+c.name;
        if(c.deprecated) {if(a)add('warning',label,'Deprecated column: '+c.deprecated,'ALTER TABLE '+q(n)+' DROP COLUMN '+q(c.name));continue;}
        if(!a&&d) {
          if(d.pk || c.unique || c.generated || (d.notnull && d.dflt_value==null)) add('manual',label,'Column needs a reviewed table rebuild or a default');
          else {
            // SQLite ADD COLUMN cannot use expression defaults.
            const def=d.dflt_value;
            if(def && !/^(?:NULL|[-+]?\d+(?:\.\d+)?|'(?:[^']|'')*')$/i.test(def)) add('manual',label,'Expression default requires manual migration');
            else add('safe',label,'Add column','ALTER TABLE '+q(n)+' ADD COLUMN '+q(c.name)+' '+d.type+(d.notnull?' NOT NULL':'')+(def!==null?' DEFAULT '+def:''));
          }
        } else if(a&&d&&columnShape(a)!==columnShape(d)) add('manual',label,'Column type, nullability, default or constraints changed; rebuild and copy data manually');
      }
      for(const a of actual.values()) if(!Object.values(t._cols).some(c=>c.name===a.name)) add('undocumented',n+'.'+a.name,'Column exists only in database');
      const ai=new Map(indexes(db,n).map(i=>[i.name,i]));
      const di=new Map(indexes(desired,n).map(i=>[i.name,i]));
      for(const [name,i] of di) {
        const a=ai.get(name);
        if(!a) {
          const count=db.prepare('SELECT count(*) AS n FROM '+q(n)).get().n;
          add(count>=100000?'warning':'safe',name,'Create index'+(count>=100000?' on large table (local threshold)':''),i.sql);
        } else if(norm(a.sql)!==norm(i.sql)) add('manual',name,'Index definition changed; review drop and recreation');
      }
      for(const [name] of ai) if(!di.has(name)) add('undocumented',name,'Index exists only in database');
      // Table-level constraints and storage options cannot safely be changed in place.
      const opts=s=>/\bSTRICT\b/i.test(s)?true:false;
      const wr=s=>/\bWITHOUT\s+ROWID\b/i.test(s);
      if(opts(old.sql)!==opts(desired.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(n).sql)||wr(old.sql)!==wr(desired.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(n).sql)) add('manual',n,'Table storage options changed; rebuild manually');
      for(const c of Object.values(t._cols)) {
        const a=actual.get(c.name), d=target.get(c.name);
        if(a&&d && c.unique) {
          const unique=db.prepare('PRAGMA index_list('+q(n)+')').all().filter(i=>i.unique).some(i=>db.prepare('PRAGMA index_info('+q(i.name)+')').all().map(x=>x.name).join(',')===c.name);
          if(!unique) add('manual',n+'.'+c.name,'Unique constraint missing; review existing data before adding');
        }
      }
    }
    for(const [n] of live) if(!wanted.has(n)&&!n.startsWith('_emu_')) add('undocumented',n,'Table exists only in database');
    return changes;
  } finally {desired.close();}
}
export function applyMigrations(db,changes,{mode='safe',confirm=()=>false}={}) {
  const summary={applied:0,skipped:0,manual:0,undocumented:0};
  const safe=changes.filter(c=>c.status==='safe');
  if(safe.length && (mode==='safe'||mode==='yes'||confirm(safe,'safe'))) {
    db.exec('BEGIN IMMEDIATE');
    try {for(const c of safe) db.exec(c.sql); db.exec('COMMIT'); summary.applied+=safe.length;}
    catch(e){db.exec('ROLLBACK');throw e;}
  } else summary.skipped+=safe.length;
  for(const c of changes.filter(c=>c.status!=='safe')) {
    if(c.status==='manual') summary.manual++;
    else if(c.status==='undocumented') summary.undocumented++;
    else if(c.status==='warning'&&(mode==='yes'||(mode==='interactive'&&confirm([c],'warning')))) {
      db.exec('BEGIN IMMEDIATE');try{db.exec(c.sql);db.exec('COMMIT');summary.applied++;}catch(e){db.exec('ROLLBACK');throw e;}
    } else summary.skipped++;
  }
  return summary;
}
