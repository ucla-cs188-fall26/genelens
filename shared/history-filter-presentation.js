import {recordedHistoryActor} from './history-action-presentation.js';

export const historyActionFilters=Object.freeze([
 ['all','All recorded actions'],['edits','DNA edits'],['annotations','Annotations'],
 ['navigation','Navigation'],['analysis','Analysis records'],['other','Other recorded changes'],
].map(([id,label])=>Object.freeze({id,label})));
const familyIds=new Set(historyActionFilters.map(row=>row.id));
const groups=new Map([
 ['edit','edits'],
 ...['annotation','updateAnnotation','removeAnnotation','restoreAnnotation','freeformAnnotation','removeFreeformAnnotation'].map(type=>[type,'annotations']),
 ...['view','selection','browse'].map(type=>[type,'navigation']),
 ...['analysis','training','generation','research'].map(type=>[type,'analysis']),
]);
const own=(value,key)=>value&&typeof value==='object'?Object.getOwnPropertyDescriptor(value,key)?.value:undefined;
export const historyActorFilterKey=id=>typeof id==='string'&&id?'actor:'+id:'unavailable';
export const validHistoryActionFilter=value=>familyIds.has(value);

// Only recorded type/actor metadata. No reducers, current state, DNA/features,
// payload serialization, or accessor invocation. Budget exhaustion conservatively
// keeps the occurrence in every family view; it never silently hides a match.
function categories(event){
 const result=new Set();let visited=0,incomplete=false;
 function visit(action,depth){
  if(visited>=1000||depth>32){incomplete=true;return;}visited++;
  const type=own(action,'type');
  if(type==='batch'){
   const actions=own(own(action,'payload'),'actions'),length=own(actions,'length');
   if(!Array.isArray(actions)||!Number.isSafeInteger(length)||length<1||length>1000){incomplete=true;return;}
   for(let index=0;index<length;index++){if(visited>=1000){incomplete=true;break;}visit(own(actions,String(index)),depth+1);}
  }else if(typeof type==='string'&&type)result.add(groups.get(type)||'other');
  else incomplete=true;
 }
 try{visit(event,0);}catch{incomplete=true;}
 if(incomplete||!result.size)result.add('other');
 return {families:[...result],incomplete};
}

export function historyFilterPresentation(events){
 const rows=[],actors=[],byId=new Map(),nameCounts=new Map();
 if(!Array.isArray(events))return {rows,actors};
 for(let index=0;index<events.length;index++){
  const descriptor=Object.getOwnPropertyDescriptor(events,String(index));if(!descriptor)continue;
  const event=descriptor.value;let actorId=null,actorName='Actor name unavailable';
  try{const id=own(event,'userId');if(typeof id==='string'&&id)actorId=id;const name=recordedHistoryActor(event);if(name!=='Actor unavailable')actorName=name;}catch{}
  const actorKey=historyActorFilterKey(actorId),category=categories(event);
  rows.push({event,index,actorKey,...category});
  if(actorId!==null&&!byId.has(actorId)){
   const actor={id:actorId,key:actorKey,name:actorName,ordinal:actors.length+1};actors.push(actor);byId.set(actorId,actor);nameCounts.set(actorName,(nameCounts.get(actorName)||0)+1);
  }
 }
 for(const actor of actors)actor.label=nameCounts.get(actor.name)>1||actor.name==='Actor name unavailable'?`${actor.name} · recorded actor ${actor.ordinal}`:actor.name;
 return {rows,actors};
}

export function filterHistoryRows(rows,{family='all',actor='all'}={}){
 return rows.filter(row=>(family==='all'||row.incomplete||row.families.includes(family))&&(actor==='all'||row.actorKey===actor));
}
