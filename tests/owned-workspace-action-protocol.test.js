import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {OWNED_WORKSPACE_ACTION_TYPES,ownedWorkspaceActionProtocol,ownedWorkspaceActionHeader,ownedWorkspaceEventProtocol} from '../shared/owned-workspace-action-protocol.js';
import {createWorkspacePublicationOwner} from '../src/owned-workspace-publication.js';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';

test('every advertised original wire type names real private constructors and a controller without becoming source authority',async()=>{
 const expected=['browse','bookmark','removeBookmark','rename','analysis','research','track','removeTrack','restore','load','edit','view','selection','annotation','overlay','freeformAnnotation','removeFreeformAnnotation','removeAnnotation','updateAnnotation','restoreAnnotation'];
 assert.deepEqual(OWNED_WORKSPACE_ACTION_TYPES,expected);assert.equal(Object.isFrozen(OWNED_WORKSPACE_ACTION_TYPES),true);
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:{id:'A'}},loadRef={current:0},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground'}),controller=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence});
 try{for(const type of expected){const entry=ownedWorkspaceActionProtocol(type);assert.equal(Object.isFrozen(entry),true);assert.equal(entry.type,type);assert.equal(entry.header,type+'-v1');assert.equal(ownedWorkspaceActionHeader(entry.header),entry);assert.equal(typeof owner[entry.begin],'function');assert.equal(typeof owner[entry.prepare],'function');assert.equal(typeof controller[entry.read],'function');assert.equal(Reflect.set(entry,'type','edit'),false);await assert.rejects(owner[entry.begin]({workspace:{id:'A'},request:{id:'unowned',type,compact:true,payload:{}},isCurrent:()=>true}),{name:'UnpreparableInputError'});await assert.rejects(owner[entry.prepare](entry,{event:{id:'unowned',type}}),{name:'UnpreparableInputError'});}}
 finally{controller.retire();owner.retire();assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});governor.dispose();}
});

test('unknown/legacy types and inherited names cannot opt into a native protocol or execute conversion hooks',()=>{
 let conversions=0;const input={toString(){conversions++;return'view';}};
 for(const value of ['batch','generation','training','undo','__proto__','constructor','toString','view-v2',null,undefined,42,input]){assert.equal(ownedWorkspaceActionProtocol(value),null);assert.equal(ownedWorkspaceActionHeader(value),null);}
 assert.equal(conversions,0);
});

test('committed grouped inverse batches are read-only and cannot opt into a standard client mutation',()=>{const entry=ownedWorkspaceEventProtocol('batch');assert.equal(entry.mode,'workspace');assert.equal(Object.isFrozen(entry),true);assert.equal(ownedWorkspaceActionProtocol('batch'),null);assert.equal(ownedWorkspaceActionHeader('batch-v1'),null);for(const value of ['unknown-original-event','__proto__',{},null])assert.equal(ownedWorkspaceEventProtocol(value),null);});


test('optional native fallback metadata never reads inherited conversion hooks',()=>{let calls=0;const before=Object.getOwnPropertyDescriptor(Object.prototype,'fallback');try{Object.defineProperty(Object.prototype,'fallback',{configurable:true,get(){calls++;return 'current-full';}});assert.equal(ownedWorkspaceActionProtocol('load').fallback,null);assert.equal(ownedWorkspaceActionProtocol('track').fallback,null);assert.equal(ownedWorkspaceActionProtocol('view').fallback,'current-full');assert.equal(calls,0);}finally{if(before)Object.defineProperty(Object.prototype,'fallback',before);else delete Object.prototype.fallback;}});

test('original committed conflict resolution is read-only native full history, never a writable mutation',()=>{const entry=ownedWorkspaceEventProtocol('conflictResolution');assert.equal(entry.mode,'workspace');assert.equal(Object.isFrozen(entry),true);assert.equal(ownedWorkspaceActionProtocol('conflictResolution'),null);assert.equal(ownedWorkspaceActionHeader('conflictResolution-v1'),null);assert.equal(OWNED_WORKSPACE_ACTION_TYPES.includes('conflictResolution'),false);});

for(const type of ['training','generation'])test('original scientific '+type+' is read-only complete native history',()=>{const entry=ownedWorkspaceEventProtocol(type);assert.equal(entry.mode,'workspace');assert.equal(Object.isFrozen(entry),true);assert.equal(ownedWorkspaceActionProtocol(type),null);assert.equal(ownedWorkspaceActionHeader(type+'-v1'),null);assert.equal(OWNED_WORKSPACE_ACTION_TYPES.includes(type),false);});

test('all original canonical reducer event origins have native read protocols while only original20 are writable',async()=>{const model=await readFile(new URL('../shared/model.js',import.meta.url),'utf8'),events=[...new Set([...model.matchAll(/case [\"']([^\"']+)[\"']:/g)].map(match=>match[1]))].sort(),advertised=[...OWNED_WORKSPACE_ACTION_TYPES,'batch','conflictResolution','training','generation'].sort();assert.deepEqual(advertised,events);assert.equal(events.length,24);assert.equal(OWNED_WORKSPACE_ACTION_TYPES.length,20);for(const type of events)assert.ok(ownedWorkspaceEventProtocol(type),type);for(const type of ['batch','conflictResolution','training','generation']){assert.equal(ownedWorkspaceEventProtocol(type).mode,'workspace');assert.equal(ownedWorkspaceActionProtocol(type),null);assert.equal(ownedWorkspaceActionHeader(type+'-v1'),null);}});
