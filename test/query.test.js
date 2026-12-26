import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { table, integer, text, boolean, json, index, eq, and, desc, sql, queryDb, migrate } from '../src/query.js';

test('schema and fluent queries with typed values and upsert', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    const users = table('users', {
      id: integer('id').primaryKey({autoIncrement:true}),
      name: text('name').notNull(),
      active: boolean('active').default(false),
      prefs: json('prefs')
    }, t => ({idx:index('idx_name').on(t.name)}));
    migrate(sqlite, users);
    const db = queryDb(sqlite);
    const [first] = await db.insert(users).values({name:'Ann',active:true,prefs:{a:1}}).returning().run();
    assert.equal(first.active,true);
    assert.deepEqual(first.prefs,{a:1});
    await db.insert(users).values({name:'Bob'}).run();
    assert.equal(await db.$count(users),2);
    assert.equal(await db.$count(users,eq(users.active,true)),1);
    const row=await db.select().from(users).where(and(eq(users.name,'Ann'),eq(users.active,true))).get();
    assert.equal(row.id,first.id);
    await db.insert(users).values({id:first.id,name:'Updated'}).onConflictDoUpdate({target:users.id,set:{name:'Updated'}}).run();
    await db.update(users).set({active:false}).where(eq(users.id,first.id)).run();
    assert.equal((await db.select().from(users).where(eq(users.id,first.id)).get()).active,false);
    assert.equal((await db.select().from(users).orderBy(desc(users.id)).limit(1).all())[0].name,'Bob');
    assert.equal((await db.get(sql`SELECT count(*) AS n FROM users WHERE ${users.id} > 0 `)).n,2);
    await db.delete(users).where(eq(users.id,first.id)).run();
    assert.equal(await db.$count(users),1);
  } finally { sqlite.close(); }
});
