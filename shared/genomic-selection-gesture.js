/** Shared graphical-DNA gesture metadata. No DNA, document, action or view state. */
export function createGenomicSelectionGesture({readContext}){
 let active=null,stable=null,snapshot=null;const listeners=new Set(),empty=Object.freeze({active:false});
 const notify=()=>{for(const listener of [...listeners])try{listener();}catch{/* An observer cannot change an admitted gesture. */}};
 const context=()=>{try{const value=readContext();return value?.owner&&value.current?.()===true?value:null;}catch{return null;}};
 const live=record=>{try{const value=context();return !!value&&value.owner===record.owner&&value.receiptCurrent(record.receipt)&&(!record.surface||record.surface.current(record.surface.owner)===true);}catch{return false;}};
 const publish=record=>{snapshot=record?Object.freeze({active:true,owner:record.owner,range:Object.freeze({...record.range}),intervals:Object.freeze(record.intervals.map(interval=>Object.freeze({...interval}))),additive:record.additive,moved:record.moved}):null;notify();};
 const cancel=()=>{const prior=active;active=null;if(snapshot){snapshot=null;notify();}return !!prior;};
 const normalize=(intervals,length)=>{const sorted=intervals.map(({start,end})=>({start,end})).sort((a,b)=>a.start-b.start),result=[];for(const interval of sorted){if(!Number.isSafeInteger(interval.start)||!Number.isSafeInteger(interval.end)||interval.start<0||interval.end<=interval.start||interval.end>length)return null;const prior=result.at(-1);if(prior&&interval.start<=prior.end)prior.end=Math.max(prior.end,interval.end);else result.push(interval);}return result.length<=100?result:null;};
 const surfaceCurrent=surface=>{try{return surface.current(surface.owner)===true;}catch{return false;}};
 function begin({coordinate,clientX,clientY,shiftKey=false,additive=false,surface}){
  const value=context();if(!value||active||!Number.isSafeInteger(coordinate)||coordinate<0||coordinate>=value.length||surface&&!surfaceCurrent(surface))return null;
  if(value.pending?.()===true||additive&&value.uncertain?.()===true){value.unavailable?.('Confirm the current selection before adding another interval.');return null;}
  const receipt=value.captureReceipt();if(!value.receiptCurrent(receipt))return null;
  const prior=stable&&stable.owner===value.owner&&live(stable)?stable.anchor:Number.isSafeInteger(value.range?.start)&&value.range.start>=0&&value.range.start<value.length?value.range.start:coordinate;
  const anchor=shiftKey?prior:coordinate,base=additive?(value.intervals?.length?value.intervals:value.range?.end>value.range?.start?[value.range]:[]):[],ticket=Object.freeze({});
  const range={start:Math.min(anchor,coordinate),end:Math.max(anchor,coordinate)+1},intervals=normalize([...base,range],value.length);if(!intervals)return null;
  active={ticket,owner:value.owner,receipt,surface,anchor,coordinate,originX:clientX,originY:clientY,shiftKey,additive,base:base.map(interval=>({...interval})),range,intervals,moved:false};publish(active);return ticket;
 }
 function move(ticket,{coordinate,clientX,clientY}){
  const record=active,value=context();if(!record||record.ticket!==ticket)return null;if(!live(record)){cancel();return null;}
  if(!Number.isSafeInteger(coordinate)||coordinate<0||coordinate>=value.length)return null;
  const moved=record.moved||Number.isFinite(clientX)&&Number.isFinite(clientY)&&Math.hypot(clientX-record.originX,clientY-record.originY)>3;
  record.moved=moved;const endpoint=moved||record.shiftKey||record.additive?coordinate:record.coordinate,range={start:Math.min(record.anchor,endpoint),end:Math.max(record.anchor,endpoint)+1},intervals=normalize([...record.base,range],value.length);
  if(!intervals){value.unavailable?.('A selection supports at most100 separate intervals.');return null;}
  if(record.range.start!==range.start||record.range.end!==range.end||snapshot?.moved!==moved){record.range=range;record.intervals=intervals;publish(record);}return snapshot;
 }
 function finish(ticket,point){
  const record=active;if(!record||record.ticket!==ticket)return null;if(!live(record)){cancel();return null;}if(!move(ticket,point)){cancel();return {status:'refused'};}if(active!==record||!live(record))return null;
  const value=context();active=null;const click=!record.moved&&!record.shiftKey&&!record.additive;
  // Only the actual original producer may return a branded write/ticket lease.
  // A coordinate-equal record or a fresh metadata capture never refreshes it.
  let result;try{result=record.additive&&record.intervals.length>1?value.commitIntervals(record.intervals):value.commitRange(record.intervals[0]??record.range);}catch(error){publish(null);value.unavailable?.(error.message);return {status:'refused'};}
  if(result?.receipt&&value.receiptCurrent(result.receipt)&&context()?.owner===record.owner)stable={owner:record.owner,anchor:record.anchor,receipt:result.receipt};else stable=null;
  result?.completion?.catch?.(error=>{if(context()?.owner===record.owner)value.unavailable?.(error.message);});publish(null);return {status:result?.receipt?(click?'click':'committed'):'refused',handled:!!result?.receipt,range:record.range,intervals:record.intervals,completion:result?.completion};
 }
 return {begin,move,finish,cancel,isCurrent:ticket=>!!active&&active.ticket===ticket&&live(active),retire(){stable=null;cancel();},subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},getSnapshot:()=>snapshot&&active&&live(active)?snapshot:empty,getServerSnapshot:()=>empty};
}
