import {wheelViewIntent} from '../shared/navigation-wheel.js';
const sameView=(a,b)=>!!a&&!!b&&['center','span','camera','rotation','sceneLevel','geneView','strand'].every(key=>a[key]===b[key]);
const sameProjection=(a,b)=>a==null&&b==null||Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((point,index)=>['x','y','coordinate'].every(key=>point[key]===b[index]?.[key]));
/** No document state. Only pending local view intent and a wheel transaction. */
export function createViewerWheelController({element,readContext,ownsEvent,scheduleFrame=requestAnimationFrame,cancelFrame=cancelAnimationFrame}){
 let active=true,pending=null,awaiting=null,frame=null,generation=0;
 const eligible=context=>active&&context?.enabled===true&&!context.blocked&&context.current?.()===true&&context.preferences?.current?.()===true;
 function cancel(){generation++;pending=null;awaiting=null;if(frame!==null)cancelFrame(frame);frame=null;}
 function classify(event,{atlas=false}={}){const native=event.nativeEvent||event,context=readContext();if(!eligible(context)||!ownsEvent(native,{atlas}))return null;const intent=context.preferences.session.classify(native,context.preferences,{owner:context.owner,width:element.clientWidth,height:element.clientHeight});return intent?.kind==='pan'&&context.supportsPan===false?null:intent;}
 function baseView(context){if(awaiting){if(awaiting.owner!==context.owner||awaiting.preference!==context.preferences.owner||sameView(context.view,awaiting.view)||!sameView(context.view,awaiting.initial))awaiting=null;}return pending?.owner===context.owner&&sameView(pending.initial,context.view)?pending.view:awaiting?.view??context.view;}
 function flush(){frame=null;const work=pending;pending=null;if(!work)return;const context=readContext();if(!eligible(context)||context.owner!==work.owner||context.preferences.owner!==work.preference||!sameView(context.view,work.initial)||!sameProjection(context.readProjection?.(),work.projection))return;awaiting={owner:work.owner,preference:work.preference,initial:context.view,view:work.view};context.applyView(work.view);}
 function wheel(event){const native=event.nativeEvent||event;if(native.biolensChromosomeZoom){native.preventDefault();native.stopPropagation();return;}const intent=classify(native);if(!intent){const current=readContext();if(eligible(current)&&ownsEvent(native,{atlas:false})&&current.preferences.session.blocked(native,current.preferences,current.owner)){native.preventDefault();native.stopPropagation();}return;}const context=readContext();if(!eligible(context))return;
  if(pending&&(pending.owner!==context.owner||pending.preference!==context.preferences.owner||!sameView(pending.initial,context.view)))cancel();
  const base=baseView(context),projection=context.readProjection?.(),projected=context.level==='sequence'&&!sameView(base,context.view)&&projection?projection.map(point=>({...point,coordinate:base.center+(point.coordinate-context.view.center)*base.span/context.view.span})):projection;
  const anchor=context.readAnchor?.(native,base),result=wheelViewIntent({intent,view:base,projection:projected,width:element.clientWidth,anchor,bounds:context.bounds,strand:context.strand,maxSpan:context.maxSpan});
  native.preventDefault();native.stopPropagation();if(result.status==='unavailable'){context.onUnavailable?.(result.reason);return;}if(result.status==='noop')return;context.takeControl?.();if(!eligible(readContext()))return;
  pending={owner:context.owner,preference:context.preferences.owner,initial:context.view,view:result.view,projection};if(frame===null){const ticket=generation;frame=scheduleFrame(()=>{if(ticket===generation)flush();});}
 }
 element.addEventListener('wheel',wheel,{passive:false});element.addEventListener('blur',cancel);
 return {element,classify,cancel,dispose(){active=false;cancel();element.removeEventListener('wheel',wheel);element.removeEventListener('blur',cancel);}};
}
