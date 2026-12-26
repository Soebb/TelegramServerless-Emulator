import test from 'node:test';
import assert from 'node:assert/strict';
import { invoke } from '../src/runtime.js';
import { storage } from '../src/storage.js';
import * as query from '../src/query.js';

test('Movie Search indexes channel media and answers inline queries', async () => {
  const s=storage(), calls=[];
  const api={async answerInlineQuery(p){calls.push(p);}};
  const modules={'sdk/db':Object.fromEntries(Object.entries(query).filter(([k])=>!['queryDb','migrate'].includes(k)))};
  const sdk={api,db:query.queryDb(s.db)};
  const opts={api:sdk,modules};
  try {
    const schema=await invoke('tgcloud','movie_search/schema',{},opts);
    for(const t of Object.values(schema)) if(t?._cols) query.migrate(s.db,t);
    // Configuration defaults to no channels. Seed a row to test search independently.
    const {media}=schema;
    await sdk.db.insert(media).values({fileId:'file1',uniqueId:'u1',fileName:'Example Movie',fileType:'video',fileSize:123,caption:'Example',updatedAt:1}).run();
    await invoke('tgcloud','movie_search/handlers/inline_query',{id:'q1',from:{id:42},query:'Example',offset:''},opts);
    assert.equal(calls.length,1);
    assert.equal(calls[0].results[0].video_file_id,'file1');
    assert.equal(calls[0].results[0].title,'Example Movie');
    await invoke('tgcloud','movie_search/handlers/inline_query',{id:'q2',from:{id:42},query:'missing',offset:''},opts);
    assert.equal(calls[1].results.length,0);
  } finally {s.close();}
});
