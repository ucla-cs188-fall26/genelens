import express from 'express';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {spawn} from 'node:child_process';

// GitHub push webhook: a signed push to the deploy branch starts the host's
// biolens-autodeploy systemd unit, which pulls, builds and restarts this server.
// Disabled unless DEPLOY_WEBHOOK_SECRET is set.
export function installDeployWebhook(app,{secret=process.env.DEPLOY_WEBHOOK_SECRET,branch=process.env.DEPLOY_BRANCH||'main',unit='biolens-autodeploy.service',start=startUnit}={}){
  if(!secret)return;
  app.post('/hooks/github-deploy',express.raw({type:'*/*',limit:'2mb'}),(req,res)=>{
    const body=Buffer.isBuffer(req.body)?req.body:Buffer.alloc(0);
    const expected=Buffer.from('sha256='+createHmac('sha256',secret).update(body).digest('hex'));
    const given=Buffer.from(String(req.get('x-hub-signature-256')||''));
    if(given.length!==expected.length||!timingSafeEqual(given,expected))return res.status(401).json({error:'Invalid signature.'});
    const event=req.get('x-github-event');
    if(event==='ping')return res.json({ok:true});
    if(event!=='push')return res.status(202).json({ignored:event});
    let ref;try{ref=JSON.parse(body.toString('utf8')).ref;}catch{return res.status(400).json({error:'Invalid payload.'});}
    if(ref!=='refs/heads/'+branch)return res.status(202).json({ignored:ref});
    start(unit);
    res.status(202).json({deploying:branch});
  });
}

function startUnit(unit){
  const child=spawn('systemctl',['--user','start','--no-block',unit],{stdio:'ignore',detached:true,env:{...process.env,XDG_RUNTIME_DIR:process.env.XDG_RUNTIME_DIR||`/run/user/${process.getuid()}`}});
  child.on('error',error=>console.error('Deploy webhook could not start',unit,error.message));
  child.unref();
}
