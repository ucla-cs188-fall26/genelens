// Private diagnostic control only. Never imports or starts the application.
export const STOP_SCHEMA='biolens-private-socket-stop/1';
export function createPrivateStopProtocol({nonce,parentPid,currentParentPid,connected,handlers,emitSignal,reply}){
 if(typeof nonce!=='string'||!/^[a-f0-9]{64}$/.test(nonce)||!Number.isSafeInteger(parentPid)||parentPid<1)throw Error('Invalid private bootstrap authority.');
 const initial=handlers();
 if(initial.length!==1||typeof initial[0]!=='function'||initial[0].name!=='start')throw Error('Expected one installed shutdown handler.');
 const shutdown=initial[0];let stopping=false;
 return message=>{
  const owned=connected()===true&&currentParentPid()===parentPid;
  const exact=message!==null&&typeof message==='object'&&!Array.isArray(message)&&Object.keys(message).sort().join(',')==='command,nonce,schema'&&message.schema===STOP_SCHEMA&&message.command==='STOP'&&message.nonce===nonce;
  const current=handlers();
  if(!owned||!exact||stopping||current.length!==1||current[0]!==shutdown){reply({schema:STOP_SCHEMA,event:'REJECTED'});return false;}
  // Freeze before notification or invocation: reentrant/duplicate STOP cannot run.
  stopping=true;reply({schema:STOP_SCHEMA,event:'STOPPING'});emitSignal();return true;
 };
}
