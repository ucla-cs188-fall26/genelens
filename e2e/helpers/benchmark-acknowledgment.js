import {createHash} from 'node:crypto';
import {applyAction,inverseAction} from '../../shared/model.js';
const definitions={
 'legacy-full-snapshot':'Legacy benchmark: request-spread event, response {workspace,event}; successful mutation and network/disk latency mocked.',
 'production-compact':'Production-shaped contiguous success: canonical event with inverse, response {event,revision}; mutation and network/disk latency still mocked; no collaborator transformation.'
};
export function benchmarkAcknowledgmentMode(environment){if(environment.BIOLENS_E2E_ACK_MODE!==undefined)throw Error('BIOLENS_E2E_ACK_MODE is not supported; set BIOLENS_ACK_MODE explicitly.');const mode=environment.BIOLENS_ACK_MODE??'legacy-full-snapshot';if(!Object.hasOwn(definitions,mode))throw Error('BIOLENS_ACK_MODE must be legacy-full-snapshot or production-compact');return mode;}
export const benchmarkProtocolIdentity=mode=>createHash('sha256').update(definitions[mode]||'invalid').digest('hex');
export function createBenchmarkAcknowledgments(mode,work,user){
 if(!Object.hasOwn(definitions,mode))throw Error('Invalid acknowledgment mode');
 const responses=[];let postEventWorkspaceGets=0;
 return {workspaceRead(){if(responses.length)postEventWorkspaceGets++;},respond(request,time=Date.now()){
  if(mode==='production-compact'&&request.compact!==true)throw Error('Production compact fixture requires actual compact:true request');
  if(mode==='production-compact'&&(!Number.isSafeInteger(request.revision)||request.revision<0||request.revision>work.revision||request.type==='edit'&&request.revision!==work.revision))throw Error('Compact benchmark cannot simulate a stale coordinate edit or invalid request revision');
  const previousServerRevision=work.revision;
  const event=mode==='legacy-full-snapshot'?{...request,revision:work.revision+1,userId:user.id,time}:{id:request.id,type:request.type,payload:request.payload,userId:user.id,userName:user.name,color:user.color,time,revision:work.revision+1};
  const next=applyAction(work.state,event);if(mode==='production-compact')event.inverse=inverseAction(work.state,event);
  work.events.push(event);work.revision=event.revision;work.state=next;
  const body=mode==='production-compact'?{event,revision:work.revision}:{workspace:work,event},serialized=JSON.stringify(body);
  if(responses.length>=1000)throw Error('Benchmark acknowledgment observation limit exceeded');
  responses.push({id:request.id,type:request.type,compactRequested:request.compact===true,requestedRevision:request.revision,previousServerRevision,eventRevision:event.revision,responseRevision:mode==='production-compact'?body.revision:body.workspace.revision,keys:Object.keys(body).sort(),responseBytes:Buffer.byteLength(serialized,'utf8')});
  return {body:serialized,contentType:'application/json'};
 },snapshot(){return {schema:'biolens-benchmark-ack/1',mode,protocolIdentity:benchmarkProtocolIdentity(mode),description:definitions[mode],responses:[...responses],postEventWorkspaceGets,transport:'Playwright route mock; not real-server latency'};}};
}
export function benchmarkProtocolFailures(report){
 const p=report?.acknowledgmentProtocol;if(!p)return []; // Historical reports retain their original gate; label as unrecorded legacy fixture.
 const failures=[];
 if(p.schema!=='biolens-benchmark-ack/1'||!Object.hasOwn(definitions,p.mode)||p.protocolIdentity!==benchmarkProtocolIdentity(p.mode))return ['Invalid benchmark acknowledgment protocol identity.'];
 const rows=p.responses,expected=p.mode==='production-compact'?['event','revision']:['event','workspace'];
 if(!Number.isSafeInteger(p.postEventWorkspaceGets)||p.postEventWorkspaceGets<0||!Array.isArray(rows)||!rows.length||rows.length>1000||rows.some(row=>!row||typeof row.id!=='string'||!row.id||typeof row.type!=='string'||typeof row.compactRequested!=='boolean'||!Number.isSafeInteger(row.requestedRevision)||row.requestedRevision<0||!Number.isSafeInteger(row.previousServerRevision)||row.previousServerRevision<0||JSON.stringify(row.keys)!==JSON.stringify(expected)||!Number.isSafeInteger(row.responseBytes)||row.responseBytes<=0||!Number.isSafeInteger(row.eventRevision)||row.eventRevision!==row.responseRevision))failures.push('Invalid acknowledgment shape, byte counts or revisions.');
 if(p.mode==='production-compact'&&(p.postEventWorkspaceGets!==0||!Array.isArray(rows)||rows.some(row=>!row||row.compactRequested!==true||row.eventRevision!==row.previousServerRevision+1||row.requestedRevision>row.previousServerRevision)))failures.push('Compact acknowledgment fixture requires true request flags and contiguous local application without full-snapshot fallback.');
 return failures;
}
export const benchmarkProtocolLabel=report=>report?.acknowledgmentProtocol?.mode||'legacy fixture (protocol not recorded)';
