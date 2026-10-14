import test from 'node:test';import assert from 'node:assert/strict';import express from 'express';import {createServer} from 'node:http';import {projectImportBody} from '../server/project-import-body.js';
test('actual HTTP project parser grants32MB only to authorized exact POST schema2, generic routes retain12MB',async()=>{
 const app=express();let authorizations=0;
 app.use(projectImportBody((req,res,next)=>{authorizations++;if(req.headers['x-declared-test-auth']!=='allowed')return res.sendStatus(401);next();}));app.use(express.json({limit:'12mb'}));app.all(/.*/,(_req,res)=>res.sendStatus(204));app.use((error,_req,res,_next)=>res.status(error.status||500).json({error:error.message}));
 const server=createServer(app);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 const big=JSON.stringify({format:'biolens-project',version:4,archive:{schema:'biolens-coherent-archive/2'},declaredParserFixture:Array.from({length:14},()=> 'A'.repeat(999999))});
 try{
  const send=(path,allowed=true,body=big)=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json',...(allowed?{'x-declared-test-auth':'allowed'}:{})},body});
  assert.equal((await send('/api/workspaces/import')).status,204);assert.equal((await send('/api/workspaces/import',false)).status,401);
  assert.equal((await send('/api/ordinary')).status,413);assert.equal((await send('/api/workspaces/import/subpath')).status,413);assert.equal(authorizations,2);
  assert.equal((await send('/api/workspaces/import',true,JSON.stringify({format:'generic-json',value:'A'.repeat(13_000_000)}))).status,413);
  assert.equal((await fetch(base+'/api/workspaces/import',{method:'GET'})).status,204);assert.equal(authorizations,3);
 }finally{await new Promise(resolve=>server.close(resolve));server.closeAllConnections();}
});
