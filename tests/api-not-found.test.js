import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {readFile} from 'node:fs/promises';
import {apiNotFound} from '../server/api-not-found.js';

test('unknown API routes return JSON404 without replacing real APIs or SPA navigation',async()=>{
  const source=await readFile(new URL('../server/index.js',import.meta.url),'utf8');
  assert.ok(source.includes('app.use(apiNotFound);'));
  assert.ok(source.indexOf('app.use(apiNotFound);')<source.indexOf('app.use(express.static(dist));'));
  const app=express();app.get('/api/known',(_req,res)=>res.json({known:true}));
  app.use(apiNotFound);app.get('/{*splat}',(_req,res)=>res.type('html').send('<html>SPA</html>'));
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  try{
    for(const [path,method] of [['/api/missing','GET'],['/api/missing','POST'],['/api','GET']]){
      const response=await fetch(base+path,{method});assert.equal(response.status,404);assert.match(response.headers.get('content-type'),/application\/json/);assert.deepEqual(await response.json(),{error:'API endpoint not found.'});
    }
    assert.deepEqual(await(await fetch(base+'/api/known')).json(),{known:true});
    for(const path of ['/workspace/example','/apiary']){const response=await fetch(base+path);assert.equal(response.status,200);assert.match(await response.text(),/SPA/);}
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
