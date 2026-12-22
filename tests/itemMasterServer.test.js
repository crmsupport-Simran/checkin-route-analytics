import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createItemMasterServer} from '../server/itemMasterServer.js';

test('shared service authenticates roles and persists versions across restarts',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'item-master-test-'));
  const users={['a'.repeat(32)]:{name:'Admin',role:'admin'},['b'.repeat(32)]:{name:'Reviewer',role:'reviewer'},['c'.repeat(32)]:{name:'Viewer',role:'viewer'}};
  const start=async()=>{const s=createItemMasterServer({database:join(dir,'master.sqlite'),users});await new Promise(r=>s.listen(0,'127.0.0.1',r));return s;};
  const stop=s=>new Promise(r=>s.close(r));
  let server=await start();
  const request=(token,action,payload)=>fetch('http://127.0.0.1:'+server.address().port+'/api/item-mapping/'+(action?'action':'state'),{
    method:action?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    ...(action?{body:JSON.stringify({action,payload})}:{})});
  try{
    assert.equal((await request('bad')).status,401);
    const master={mode:'replace',expectedVersion:'',items:[{sku:'ABC-123',name:'Angle Cock'}]};
    assert.equal((await request('b'.repeat(32),'master',master)).status,403);
    const response=await request('a'.repeat(32),'master',master);assert.equal(response.status,200);
    const state=await response.json();
    assert.equal((await request('c'.repeat(32),'reject',{identity:'x'})).status,403);
    assert.equal((await request('a'.repeat(32),'master',master)).status,400);
    assert.equal((await request('b'.repeat(32),'approvals',{version:state.activeVersion,entries:[{identity:'x',sku:'ABC-123',version:state.activeVersion,reason:'Checked'}]})).status,200);
    await stop(server);server=await start();
    const restored=await (await request('c'.repeat(32))).json();
    assert.equal(restored.activeVersion,state.activeVersion);assert.equal(restored.approvals.x.approvedBy,'Reviewer');
  }finally{await stop(server);rmSync(dir,{recursive:true,force:true});}
});
