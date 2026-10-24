// Recorded metadata only. This never calls reducers, reads DNA/features, or
// borrows the current workspace to explain a historical event.
const value=(object,key)=>{
 const descriptor=object&&typeof object==='object'?Object.getOwnPropertyDescriptor(object,key):null;
 return descriptor&&'value'in descriptor?descriptor.value:undefined;
};
const sourceFields=['id','label','type','kind','source','sourceVersion','assembly','contig','chrom','url','hubUrl','hub','track','table','units','vcfDatasetIdentity'];
function header(track){
 if(!track||typeof track!=='object'||Array.isArray(track))return null;
 const id=value(track,'id');if(typeof id!=='string'||!id)return null;
 const result={};
 for(const key of sourceFields){
  const descriptor=Object.getOwnPropertyDescriptor(track,key);
  if(descriptor&&!('value'in descriptor))return null;
  const item=descriptor?.value;
  if(item!==undefined&&item!==null&&!['string','number','boolean'].includes(typeof item))return null;
  result[key]=item;
 }
 const imported=value(track,'importDataset');
 if(imported!==undefined){
  const context=value(imported,'context');
  for(const key of ['id'])result['import.'+key]=value(imported,key);
  for(const key of ['schema','assembly','textHash','contigCatalogHash','baselineMinimumsHash','format'])result['import.context.'+key]=value(context,key);
 }
 return result;
}
const equal=(left,right)=>!!left&&!!right&&Object.keys(left).length===Object.keys(right).length&&Object.keys(left).every(key=>Object.is(left[key],right[key]));
function scale(track){
 const descriptor=track&&Object.getOwnPropertyDescriptor(track,'scaleLock');
 if(descriptor&&!('value'in descriptor))return null;
 if(descriptor?.value===undefined||descriptor.value===null)return {automatic:true};
 const lock=descriptor.value;
 if(!Array.isArray(lock)||lock.length!==2)return null;
 const min=value(lock,'0'),max=value(lock,'1');
 return Number.isFinite(min)&&Number.isFinite(max)&&min<=0&&max>=0&&max>min?{min,max}:null;
}
export function recordedHistoryActor(event){const name=value(event,'userName');return typeof name==='string'&&name.trim()?name:'Actor unavailable';}
export function recordedHistoryTime(event){
 const time=value(event,'time');
 if(typeof time!=='number'&&typeof time!=='string'||typeof time==='string'&&!time.trim())return 'Time unavailable';
 const date=new Date(time);return Number.isFinite(date.getTime())?date.toLocaleString():'Time unavailable';
}
function catalog(state){
 const tracks=value(state,'tracks');if(!Array.isArray(tracks))return null;
 const map=new Map();
 for(let index=0;index<tracks.length;index++){
  const track=value(tracks,String(index)),head=header(track);if(!head||map.has(head.id))return null;
  map.set(head.id,{head,scale:scale(track)});
 }
 return map;
}
function supportedRestoration(restore,head,size){
 const schema=value(restore,'schema'),index=value(restore,'index'),intentsPresent=value(restore,'intentsPresent'),intentIndex=value(restore,'intentIndex'),intent=value(restore,'intent'),overlayPresent=value(restore,'overlayPresent'),overlayValue=value(restore,'overlayValue');
 return (head.source==='User import'||head.source==='User VCF import'||typeof head['import.id']==='string')&&schema===1&&Number.isSafeInteger(index)&&index>=0&&index<=size&&typeof intentsPresent==='boolean'&&Number.isSafeInteger(intentIndex)&&intentIndex>=-1&&intentIndex<=size&&(intentsPresent||intentIndex===-1)&&(intentIndex===-1?intent===null:!!intent&&typeof intent==='object'&&!Array.isArray(intent)&&value(intent,'id')===head.id)&&typeof overlayPresent==='boolean'&&(overlayPresent?typeof overlayValue==='boolean':overlayValue===null);
}
export const recordedActionLabels=Object.freeze({
 load:'opened a sequence',edit:'edited DNA',annotation:'added an annotation',
 updateAnnotation:'updated an annotation',removeAnnotation:'removed an annotation',restoreAnnotation:'restored an annotation',
 freeformAnnotation:'added a freeform annotation',removeFreeformAnnotation:'removed a freeform annotation',
 overlay:'changed a layer',view:'changed the view',selection:'selected a range',browse:'browsed a reference region',
 bookmark:'named a version',removeBookmark:'removed a named version',conflictResolution:'recorded a conflict resolution',
 analysis:'recorded an analysis result',training:'recorded a model result',generation:'recorded a generated candidate',research:'recorded a research result',
 restore:'restored a version',rename:'renamed the workspace',removeTrack:'removed an evidence source',batch:'recorded an operation transaction',
 track:'changed an evidence source',
});

/** One result per original row, including unknown/ambiguous records. */
export function historyEventSummaries({initial,events}){
 if(!Array.isArray(events))return [];
 let sources=catalog(initial),expected=1;const ids=new Set();
 function apply(event,depth=0){
  const type=value(event,'type'),payload=value(event,'payload');let label=recordedActionLabels[type]??'recorded a workspace change';
  if(depth>32){sources=null;return label;}
  if(type==='track'){
   const next=header(payload),prior=next&&sources?.get(next.id),nextScale=scale(payload);
   const restoration=value(event,'importRestore');
   if(restoration!==undefined&&(!sources||!next||prior||!supportedRestoration(restoration,next,sources.size))){sources=null;return label;}
   if(sources&&next){
    if(!prior)label=restoration!==undefined?'restored an evidence source':'added an evidence source';
    else if(equal(prior.head,next)&&prior.scale&&nextScale&&!equal(prior.scale,nextScale))label='changed a source scale';
    else label='updated an evidence source';
    sources.set(next.id,{head:next,scale:nextScale});
   }else sources=null;
  }else if(type==='removeTrack')sources?.delete(value(payload,'id'));
  else if(type==='load')sources=catalog({tracks:value(payload,'tracks')??[]});
  else if(type==='restore')sources=catalog(value(payload,'state'));
  else if(type==='batch'){
   const actions=value(payload,'actions');
   if(!Array.isArray(actions)||actions.length<1||actions.length>1000)sources=null;
   else for(let index=0;index<actions.length;index++)apply(value(actions,String(index)),depth+1);
  }
  return label;
 }
 return events.map(event=>{
  const revision=value(event,'revision'),id=value(event,'id');
  if(!Number.isSafeInteger(revision)||revision!==expected||typeof id!=='string'||!id||ids.has(id))sources=null;
  if(typeof id==='string')ids.add(id);expected=Number.isSafeInteger(revision)?revision+1:NaN;
  return {label:apply(event)};
 });
}
