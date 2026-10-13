import {replay} from '../shared/model.js';
import {optimizationExecutionContext,verifiedOptimizationSource} from '../shared/optimization-source.js';
import {boundedOptimizationInvocation,validOptimizationInvocationPosition} from '../shared/optimization-invocation.js';
const invariantActions=new Set(['browse','bookmark','removeBookmark','conflictResolution','annotation','updateAnnotation','removeAnnotation','restoreAnnotation','freeformAnnotation','removeFreeformAnnotation','overlay','track','removeTrack','selection','view','rename','analysis','training','generation','research']);
const caches=new WeakMap(),CACHE_LIMIT=32;
const reject=(message,status=409)=>{throw Object.assign(new Error(message),{status});};
const canonical=value=>JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
function authoritativeContext(workspace,invocation){
 const events=workspace.events;
 if(!Array.isArray(events)||!workspace.initial||invocation.eventCount>events.length)reject('Original optimization history is unavailable. Retain the input and review its source before retrying.');
 const head=invocation.eventCount?events[invocation.eventCount-1]:null,revision=head?.revision??0;
 if((head?.id??null)!==invocation.headEventId||revision!==invocation.workspaceRevision)reject('Original optimization history identity no longer matches. Retain the input and review its source.');
 if(invocation.scope==='scenario')return null;
 // Checking the declared original head alone is insufficient: a forged earlier
 // position cannot borrow today's DNA/map. Only explicitly invariant tail events
 // allow equivalent current context without historical reconstruction.
 if(invocation.eventCount===events.length||events.slice(invocation.eventCount).every(event=>invariantActions.has(event.type)))return optimizationExecutionContext(workspace.state);
 let cache=caches.get(workspace);
 if(!cache||cache.initial!==workspace.initial||cache.events!==events||cache.length>events.length){cache={initial:workspace.initial,events,length:events.length,contexts:new Map()};caches.set(workspace,cache);}else cache.length=events.length;
 const key=JSON.stringify([invocation.eventCount,invocation.workspaceRevision,invocation.headEventId]);
 if(cache.contexts.has(key)){const context=cache.contexts.get(key);cache.contexts.delete(key);cache.contexts.set(key,context);return structuredClone(context);}
 let context;try{context=optimizationExecutionContext(replay(workspace.initial,events,invocation.eventCount));}catch{reject('Original optimization source cannot be reconstructed. Retain the input and review its source.');}
 cache.contexts.set(key,structuredClone(context));if(cache.contexts.size>CACHE_LIMIT)cache.contexts.delete(cache.contexts.keys().next().value);return context;
}
/** Validate before reservation/dispatch; return only server-derived source data. */
export function verifyOptimizationInvocation(workspace,invocation,{kind,input}={}){
 if(invocation==null)return null; // Legacy callers did not claim an original source.
 let snapshot;try{snapshot=boundedOptimizationInvocation(invocation);}catch(error){reject(error.message,400);}
 if(!validOptimizationInvocationPosition(snapshot)||snapshot.workspaceId!==workspace.id)reject('Invalid original optimization invocation identity.',400);
 let context;try{context=boundedOptimizationInvocation(authoritativeContext(workspace,snapshot));}catch(error){if(error.status)throw error;reject('Original optimization source is unavailable or exceeds its bounded snapshot. Retain the input and review its source.');}
 if(canonical(snapshot.context)!==canonical(context))reject('Original optimization source context differs from authoritative history. Retain the input and relink or review its source.');
 if(snapshot.scope==='sequence'&&!verifiedOptimizationSource(kind,input,context))reject('Optimization inputs do not match the declared original source. Keep this dataset detached or review its source.');
 return {...snapshot,context,verification:'authoritative-workspace-history'};
}
