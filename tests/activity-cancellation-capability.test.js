import test from 'node:test';
import assert from 'node:assert/strict';
import {activityCancellationCapability} from '../shared/activity-cancellation-capability.js';
const backend='a'.repeat(64);
function input(kind='models'){
 return {selection:{kind,id:'job'},actorId:'submitter',actorAvailable:true,workspace:{id:'w',owner:'owner'},readOnly:false,mutationsAllowed:true,
  snapshot:{models:[{id:'job',workspaceId:'w',status:'training'}],jobs:[{id:'job',userId:'submitter',status:'running',backendKey:backend,remoteId:'original-provider-job',providerContract:{manifest:{cancellation:{supported:true}}}}],similarity:[{id:'job',status:'RUNNING'}],computations:[{id:'run',workspaceId:'w',userId:'submitter',action:'training',provider:'local-training',jobId:'job',status:'running'}]},
  af3Config:{configured:true,providerIdentity:backend,cancellationSupported:true,legacyCancellationSupported:false}};
}
test('model owner or exact training submitter can request existing model endpoint, not model.userId guess',()=>{
 const value=input();assert.deepEqual(activityCancellationCapability(value),{allowed:true,endpoint:'/workspaces/w/models/job/cancel',kind:'models',id:'job'});
 value.snapshot.computations=[];assert.equal(activityCancellationCapability(value).allowed,false);
 value.actorId='owner';assert.equal(activityCancellationCapability(value).allowed,true);
 value.actorId='foreign';value.snapshot.models[0].userId='foreign';assert.equal(activityCancellationCapability(value).allowed,false);
});
test('AF3 requires owner/submitter, recorded+current support and original backend/remote identity',()=>{
 const value=input('jobs');assert.equal(activityCancellationCapability(value).endpoint,'/workspaces/w/alphafold/jobs/job/cancel');
 for(const patch of [{configured:false},{providerIdentity:'b'.repeat(64)},{cancellationSupported:false}])assert.equal(activityCancellationCapability({...value,af3Config:{...value.af3Config,...patch}}).allowed,false);
 for(const patch of [{userId:'foreign'},{remoteId:null},{providerContract:{manifest:{cancellation:{supported:false}}}},{status:'completed'},{cancellation:{status:'unknown'}}])assert.equal(activityCancellationCapability({...value,snapshot:{...value.snapshot,jobs:[{...value.snapshot.jobs[0],...patch}]}}).allowed,false);
});
test('legacy AF3 support is explicit, never inferred from current manifest',()=>{
 const value=input('jobs');delete value.snapshot.jobs[0].providerContract;
 assert.equal(activityCancellationCapability(value).allowed,false);value.af3Config.legacyCancellationSupported=true;assert.equal(activityCancellationCapability(value).allowed,true);
});
test('null/viewer/history/denied capability and duplicate or missing identity refuse; unsupported kinds have no endpoint',()=>{
 const value=input();for(const patch of [{actorAvailable:false},{actorId:null},{readOnly:true},{mutationsAllowed:false}])assert.equal(activityCancellationCapability({...value,...patch}).allowed,false);
 value.snapshot.models.push({...value.snapshot.models[0]});assert.equal(activityCancellationCapability(value).allowed,false);
 for(const kind of ['similarity','computations','unknown']){const result=activityCancellationCapability({...input(),selection:{kind,id:'job'}});assert.equal(result.allowed,false);assert.equal('endpoint'in result,false);}
});
test('conflicting training submitter proofs and declared foreign model workspace refuse',()=>{
 const value=input();value.snapshot.computations.push({...value.snapshot.computations[0],id:'conflict',userId:'foreign'});
 assert.equal(activityCancellationCapability(value).allowed,false);
 const foreign=input();foreign.snapshot.models[0].workspaceId='other';foreign.actorId='owner';assert.equal(activityCancellationCapability(foreign).allowed,false);
});
test('original route IDs are encoded and terminal/cancellation statuses remain case-exact',()=>{
 const value=input();value.selection.id='job/with space';value.workspace.id='work/space';value.actorId='owner';value.snapshot.models[0].id=value.selection.id;value.snapshot.models[0].workspaceId=value.workspace.id;
 assert.equal(activityCancellationCapability(value).endpoint,'/workspaces/work%2Fspace/models/job%2Fwith%20space/cancel');
 for(const status of ['completed','complete','failed','cancelled','interrupted','cancelling','TRAINING','Unknown',undefined]){
  const denied=input();denied.snapshot.models[0].status=status;assert.equal(activityCancellationCapability(denied).allowed,false);
 }
 for(const status of ['requested','unknown','confirmed']){const denied=input();denied.snapshot.models[0].cancellation={status};assert.equal(activityCancellationCapability(denied).allowed,false);}
 for(const config of [null,{},false,{configured:true,providerIdentity:backend,cancellationSupported:'true'}]){
  const result=activityCancellationCapability({...input('jobs'),af3Config:config});assert.equal(result.allowed,false);assert.equal('endpoint'in result,false);
 }
});
