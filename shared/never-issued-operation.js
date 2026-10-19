// Ephemeral local capabilities only. Neither tickets nor proof survive JSON or
// reload, and absence of a journal record alone NEVER establishes non-issuance.
const tickets=new WeakMap(),failures=new WeakMap();
const fields=['operationId','userId','workspaceId','type'];
const object=value=>value!==null&&typeof value==='object';
const valid=identity=>object(identity)&&fields.every(field=>typeof identity[field]==='string'&&identity[field].length>0&&identity[field].length<=(field==='operationId'?80:128)&&!/[\u0000-\u001f\u007f]/.test(identity[field]));
const same=(left,right)=>valid(right)&&fields.every(field=>left[field]===right[field]);
export function createOperationIssueTicket(identity){
 if(!valid(identity))throw Error('Exact operation issue identity required.');
 const ticket=Object.freeze({});tickets.set(ticket,{identity:Object.freeze(Object.fromEntries(fields.map(field=>[field,identity[field]]))),phase:'fresh'});return ticket;
}
export function markOperationJournalAttempt(ticket,identity){
 const record=object(ticket)?tickets.get(ticket):null;if(!record||!same(record.identity,identity))return false;
 if(record.phase!=='dispatched')record.phase='journal-attempted';return true;
}
export function markOperationDispatch(ticket,identity){
 const record=object(ticket)?tickets.get(ticket):null;if(!record||!same(record.identity,identity))return false;
 record.phase='dispatched';return true;
}
export function createNeverIssuedFailure(message,{ticket,identity,readJournalEntries}={}){
 const error=new Error(String(message));const record=object(ticket)?tickets.get(ticket):null;
 if(!record||record.phase!=='fresh'||!same(record.identity,identity)||typeof readJournalEntries!=='function')return error;
 try{
  const entries=readJournalEntries();if(!Array.isArray(entries)||entries.some(entry=>!object(entry?.request)||!valid({operationId:entry.request.id,userId:entry.request.userId,workspaceId:entry.request.workspaceId,type:entry.request.type})))return error;
  if(entries.some(entry=>entry.request.id===identity.operationId&&entry.request.workspaceId===identity.workspaceId))return error;
 }catch{return error;}
 // A later misuse that attempts journal/dispatch permanently invalidates this
 // proof; the same opaque capability can never certify a second fresh failure.
 record.phase='never-issued';failures.set(error,{ticket,identity:record.identity});return error;
}
export function isNeverIssuedFailure(error,identity){
 const proof=object(error)?failures.get(error):null;
 return !!proof&&same(proof.identity,identity)&&tickets.get(proof.ticket)?.phase==='never-issued';
}
