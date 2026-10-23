const sourceEvents=new Set(['track','removeTrack','overlay','edit','batch','load','restore','browse']);
/** Validate the complete admitted receipt prefix, not only the last source row.
 * History selects its own prefix; later head receipts are not historical data. */
export function evidenceScaleReceiptEpoch(work,historyIndex=null){
 try{
  const revision=work?.revision,events=work?.events,end=historyIndex??revision;
  if(!Number.isInteger(revision)||revision<0||!Array.isArray(events)||events.length<revision||!Number.isInteger(end)||end<0||end>revision)return null;
  let epoch='';const ids=new Set();
  for(let index=0;index<revision;index++){
   const event=events[index];if(!event||typeof event.id!=='string'||!event.id||typeof event.type!=='string'||!event.type||ids.has(event.id))return null;ids.add(event.id);
   if(index<end&&sourceEvents.has(event.type))epoch=event.id;
  }
  return epoch;
 }catch{return null;}
}
