import {createHash} from 'node:crypto';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
// Pure failure retention: never copy Error.message, paths, IPC nonce or claim
// EOF/exit/admission not actually observed. Prefix bytes stay explicitly partial.
export function retainedFixture({stdout,stderr,nonce,stage,exit,eof=false,partial=false,failed=false,cleanupFailed=false}){
 if(!['starting','ready','health','stopping','collecting','admitted','killed'].includes(stage))throw Error('Invalid fixture retention stage.');
 const logs={};for(const [name,raw]of Object.entries({stdout,stderr})){
  const text=raw.toString('utf8'),redacted=typeof nonce==='string'&&nonce.length>0&&text.includes(nonce);
  const bytes=redacted?Buffer.from(text.split(nonce).join('[PRIVATE_NONCE_REDACTED]'),'utf8'):Buffer.from(raw);
  logs[name]={bytes,receipt:{retainedBytes:bytes.length,retainedSha256:sha(bytes),observedPrefixBytes:raw.length,observedPrefixSha256:sha(raw),redacted}};
 }
 return {logs,receipt:{schema:'biolens-private-bootstrap-retention/1',diagnosticOnly:true,strictAcceptance:false,stage,failed:failed===true,cleanupFailed:cleanupFailed===true,partial:partial===true,exit:exit?{code:exit.code,signal:exit.signal}:null,pipeEOF:eof===true,admitted:stage==='admitted'&&!failed&&!cleanupFailed&&!partial&&eof===true&&exit?.code===0&&exit.signal===null&&!logs.stdout.receipt.redacted&&!logs.stderr.receipt.redacted,stdout:logs.stdout.receipt,stderr:logs.stderr.receipt}};
}
