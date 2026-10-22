// Private diagnostic control only. Never imports or starts the application.
export const STOP_SCHEMA='biolens-private-socket-stop/1';
export function createPrivateStopProtocol({nonce,parentPid,currentParentPid,connected,handlers,emitSignal,reply}){
 if(typeof nonce!=='string'||!/^[a-f0-9]{64}$/.test(nonce)||!Number.isSafeInteger(parentPid)||parentPid<1)throw Error('Invalid private bootstrap authority.');
 const initial=handlers();
 if(initial.length!==1||typeof initial[0]!=='function'||initial[0].name!=='start')throw Error('Expected one installed shutdown handler.');
 const shutdown=initial[0];let stopping=false,rejectionSent=false,deliveryUnconfirmed=false;
 const notify=value=>{try{if(reply(value)===false)deliveryUnconfirmed=true;}catch{deliveryUnconfirmed=true;}};
 return message=>{
  const owned=connected()===true&&currentParentPid()===parentPid;
  const exact=message!==null&&typeof message==='object'&&!Array.isArray(message)&&Object.keys(message).sort().join(',')==='command,nonce,schema'&&message.schema===STOP_SCHEMA&&message.command==='STOP'&&message.nonce===nonce;
  const current=handlers();
  if(!owned||!exact||stopping||current.length!==1||current[0]!==shutdown){if(!rejectionSent){rejectionSent=true;notify({schema:STOP_SCHEMA,event:'REJECTED'});}return {invoked:false,deliveryUnconfirmed};}
  // Freeze before notification or invocation: reentrant/duplicate STOP cannot run.
  stopping=true;notify({schema:STOP_SCHEMA,event:'STOPPING'});
  // Notification failure must not strand the positively owned graceful stop.
  // This local status is not a persisted delivery/completion acknowledgement.
  try{emitSignal();return {invoked:true,deliveryUnconfirmed};}catch{return {invoked:false,deliveryUnconfirmed,localError:'shutdown-invocation-failed'};}
 };
}
