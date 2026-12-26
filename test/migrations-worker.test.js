import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {table,integer,text,index} from '../src/query.js';
import {planMigrations,applyMigrations} from '../src/migrations.js';
import {worker} from '../src/worker.js';

test('migration preview, additive changes, manual changes and explicit drops',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    const initial=table('users',{id:integer('id').primaryKey(),name:text('name')});
    let p=planMigrations(db,{initial});
    assert.equal(p[0].status,'safe');
    assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='users'").get().n,0);
    applyMigrations(db,p,{mode:'safe'});
    db.exec("INSERT INTO users VALUES (1,'Ann')");
    const next=table('users',{id:integer('id').primaryKey(),name:text('name'),age:integer('age').default(0)},t=>({idx:index('idx_age').on(t.age)}));
    p=planMigrations(db,{next});
    assert.equal(p.filter(c=>c.status==='safe').length,2);
    applyMigrations(db,p,{mode:'safe'});
    assert.equal(db.prepare('SELECT age FROM users').get().age,0);
    assert.deepEqual(planMigrations(db,{next}),[]);
    const changed=table('users',{id:integer('id').primaryKey(),name:integer('name'),age:integer('age').default(0)});
    p=planMigrations(db,{changed});
    assert.ok(p.some(c=>c.status==='manual'));
    const removed=table('users',{id:integer('id').primaryKey(),name:text('name').deprecated('old'),age:integer('age').default(0)});
    p=planMigrations(db,{removed});
    assert.ok(p.some(c=>c.status==='warning'));
    applyMigrations(db,p,{mode:'safe'});
    assert.equal(db.prepare('SELECT name FROM users').get().name,'Ann');
    applyMigrations(db,p,{mode:'yes'});
    assert.throws(()=>db.prepare('SELECT name FROM users').get());
  } finally {db.close();}
});

test('undeclared tables are never dropped',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE legacy (id INTEGER)');
    const p=planMigrations(db,{});
    assert.equal(p[0].status,'undocumented');
    applyMigrations(db,p,{mode:'yes'});
    assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE name='legacy'").get());
  } finally {db.close();}
});

test('worker polls automatically and stops on abort',async()=>{
  const controller=new AbortController();let ticks=0,drains=0;
  await worker({interval:2,signal:controller.signal,run:()=>{},
    schedules:{async tick(){ticks++;}},
    async drain(){if(++drains>=3)controller.abort();}});
  assert.ok(ticks>=1);assert.equal(drains,3);
});
