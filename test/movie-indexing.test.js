import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { invoke } from '../src/runtime.js';
import { storage } from '../src/storage.js';
import { taskQueue } from '../src/tasks.js';
import * as query from '../src/query.js';

test('Movie Search historical indexing, FloodWait, missing post and inline search', async () => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'movie-test-'));
  await fs.cp('tgcloud/movie_search',path.join(root,'movie_search'),{recursive:true});
  await fs.writeFile(path.join(root,'movie_search/lib/config.js'),
    'export const config = '+JSON.stringify({admins:[42],channels:[-100123],authChannel:null,authUsers:[],searchCaptions:true,cacheTime:300,startMessage:'Hello'})+';');
  let now=Date.now(), attempts=0; const calls=[];
  const s=storage(':memory:',()=>now);
  const tasks=taskQueue(s.db,root,()=>now,'movie_search');
  const api={
    async sendMessage(p){calls.push(['send',p]);},
    async forwardMessage(p){
      if(p.message_id===1 && attempts++===0) throw {code:429,parameters:{retry_after:10}};
      if(p.message_id===2) throw {code:400,description:'message to forward not found'};
      return {message_id:100+p.message_id,video:{file_id:'file'+p.message_id,file_unique_id:'u'+p.message_id,file_name:'Movie '+p.message_id},caption:'Film'};
    },
    async deleteMessage(p){calls.push(['delete',p]);},
    async answerInlineQuery(p){calls.push(['inline',p]);}
  };
  const sdk={api,db:query.queryDb(s.db),tasks};
  const modules={'sdk/db':Object.fromEntries(Object.entries(query).filter(([k])=>!['queryDb','migrate'].includes(k)))};
  const run=(entry,payload)=>invoke(root,'movie_search/'+entry,payload,{api:sdk,modules});
  try {
    const schema=await invoke(root,'movie_search/schema',{}, {api:sdk,modules});
    for(const t of Object.values(schema)) if(t?._cols) query.migrate(s.db,t);
    const msg={chat:{id:42,type:'private'},from:{id:42}};
    await run('handlers/message',{...msg,text:'/index'});
    await run('handlers/message',{...msg,forward_origin:{type:'channel',chat:{id:-100123},message_id:3}});
    const drain=()=>tasks.drain((entry,payload)=>invoke(root,entry,payload,{api:sdk,modules}));
    await drain(); assert.equal(s.db.prepare('SELECT count(*) n FROM media').get().n,0);
    now+=11000; await drain();
    for(let i=0;i<5;i++){now+=4000; await drain();}
    const job=JSON.parse(s.db.prepare('SELECT state FROM index_jobs').get().state);
    assert.equal(job.status,'done'); assert.equal(job.saved,2); assert.equal(job.skipped,1);
    assert.equal(calls.filter(x=>x[0]==='delete').length,2);
    await run('handlers/inline_query',{id:'q',from:{id:42},query:'Movie',offset:''});
    assert.equal(calls.at(-1)[1].results.length,2);
  } finally {s.close(); await fs.rm(root,{recursive:true,force:true});}
});
