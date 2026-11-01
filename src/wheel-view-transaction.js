export const sameWheelView=(left,right)=>!!left&&!!right&&['center','span','camera','rotation','sceneLevel','geneView','strand'].every(key=>left[key]===right[key]);
const sameProjection=(left,right)=>left==null&&right==null||Array.isArray(left)&&Array.isArray(right)&&left.length===right.length&&left.every((point,index)=>['x','y','coordinate'].every(key=>point[key]===right[index]?.[key]));

/** One coalesced local view intent. No DOM event or document/science owner is retained. */
export function createWheelViewTransaction({readContext,isEligible,scheduleFrame,cancelFrame}){
 let pending=null,awaiting=null,frame=null,generation=0;
 function cancel(){
  generation++;pending=null;awaiting=null;
  if(frame!==null)cancelFrame(frame);
  frame=null;
 }
 function baseView(context){
  if(pending&&(pending.owner!==context.owner||pending.preference!==context.preferences.owner||!sameWheelView(pending.initial,context.view)))cancel();
  if(awaiting&&(awaiting.owner!==context.owner||awaiting.preference!==context.preferences.owner||sameWheelView(context.view,awaiting.view)||!sameWheelView(context.view,awaiting.initial)))awaiting=null;
  return pending?.owner===context.owner&&sameWheelView(pending.initial,context.view)?pending.view:awaiting?.view??context.view;
 }
 function flush(){
  frame=null;const work=pending;pending=null;if(!work)return;
  const context=readContext();
  if(!isEligible(context)||context.owner!==work.owner||context.preferences.owner!==work.preference||
    !sameWheelView(context.view,work.initial)||!sameProjection(context.readProjection?.(),work.projection))return;
  awaiting={owner:work.owner,preference:work.preference,initial:context.view,view:work.view};
  (work.kind==='pan'&&context.applyPanView?context.applyPanView:context.applyView)(work.view);
 }
 function enqueue(context,kind,view,projection){
  pending={kind,owner:context.owner,preference:context.preferences.owner,initial:context.view,view,projection};
  if(frame===null){const ticket=generation;frame=scheduleFrame(()=>{if(ticket===generation)flush();});}
 }
 return {baseView,enqueue,cancel};
}

