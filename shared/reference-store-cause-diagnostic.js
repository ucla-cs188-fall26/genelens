let collectors;
const own=(value,key)=>{const descriptor=Object.getOwnPropertyDescriptor(value,key);return descriptor&&Object.hasOwn(descriptor,'value')?descriptor.value:undefined;};
export const referenceStoreDiagnosticEnabled=host=>{try{return !!host&&own(host,'__BIOLENS_REFERENCE_STORE_DIAGNOSTIC__')===true;}catch{return false;}};
const events=new Set(['delivery-queued','delivery-start','delivery-validated','delivery-cleanup','delivery-chosen','delivery-retired','task-created','consumer-joined','task-admitted','consumer-settled','consumer-release','task-cancelled']);
const causes=new Set(['winner-selection','last-delivery-subscriber','task-finished','store-disposed','explicit-release','signal-abort','acquire-failed','last-consumer']);
const kinds=new Set(['foreground','background','selected','prefetch']);
const purposes=new Set(['visible-sequence','motif-halo','transcript-flank','prefetch']);
const statuses=new Set(['ready','unloaded','partial','failed','cancelled','confirmed','unconfirmed']);
export function recordReferenceStoreCause(host,input){
 try{
  if(!referenceStoreDiagnosticEnabled(host))return;
  collectors??=new WeakMap();
  let collector=collectors.get(host);
  if(!collector){
   collector={ids:new WeakMap(),next:1,rows:[],overflow:false};collectors.set(host,collector);
   Object.defineProperty(host,'__BIOLENS_REFERENCE_STORE_CAUSES__',{configurable:true,value:Object.freeze({snapshot:()=>({rows:collector.rows.map(row=>({...row})),overflow:collector.overflow})})});
  }
  if(collector.rows.length>=128){collector.overflow=true;return;}
  const id=value=>{if(!value||!['object','function'].includes(typeof value))return null;if(!collector.ids.has(value))collector.ids.set(value,collector.next++);return collector.ids.get(value);};
  const enumeration=(key,allowed)=>{const value=own(input,key);return allowed.has(value)?value:null;};
  const integer=key=>{const value=own(input,key);return Number.isSafeInteger(value)&&value>=0?value:null;};
  const row={index:collector.rows.length+1,event:enumeration('event',events),cause:enumeration('cause',causes),kind:enumeration('kind',kinds),purpose:enumeration('purpose',purposes),status:enumeration('status',statuses),task:id(own(input,'task')),delivery:id(own(input,'delivery')),consumer:id(own(input,'consumer')),source:id(own(input,'source')),generation:id(own(input,'generation')),start:integer('start'),end:integer('end'),subscribers:integer('subscribers'),winner:own(input,'winner')===true,ordinary:own(input,'ordinary')===true};
  collector.rows.push(row);
  return Object.freeze({task:row.task,delivery:row.delivery,source:row.source,start:row.start,end:row.end,kind:row.kind});
 }catch{/* Test-only collection cannot change store behavior. */}
}
