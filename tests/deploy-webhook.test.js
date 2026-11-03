import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {createHmac} from 'node:crypto';
import {installDeployWebhook} from '../server/deploy-webhook.js';

test('deploy webhook starts the unit only for a signed push to the deploy branch',async()=>{
 const started=[],app=express();installDeployWebhook(app,{secret:'s3cret',start:unit=>started.push(unit)});
 const server=app.listen(0);await new Promise(resolve=>server.once('listening',resolve));
 const url=`http://127.0.0.1:${server.address().port}/hooks/github-deploy`;
 const send=(payload,{event='push',secret='s3cret'}={})=>{const body=JSON.stringify(payload);return fetch(url,{method:'POST',headers:{'content-type':'application/json','x-github-event':event,'x-hub-signature-256':'sha256='+createHmac('sha256',secret).update(body).digest('hex')},body});};
 try{
  assert.equal((await send({ref:'refs/heads/main'},{secret:'wrong'})).status,401);
  assert.equal((await fetch(url,{method:'POST',body:'{}'})).status,401);
  assert.equal((await send({zen:'hi'},{event:'ping'})).status,200);
  assert.equal((await send({ref:'refs/heads/other'})).status,202);
  assert.deepEqual(started,[]);
  assert.equal((await send({ref:'refs/heads/main'})).status,202);
  assert.deepEqual(started,['biolens-autodeploy.service']);
 }finally{server.close();}
});

test('deploy webhook is not installed without a secret',async()=>{
 const app=express();installDeployWebhook(app,{secret:''});app.use((req,res)=>res.status(404).end());
 const server=app.listen(0);await new Promise(resolve=>server.once('listening',resolve));
 try{assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/hooks/github-deploy`,{method:'POST'})).status,404);}finally{server.close();}
});
