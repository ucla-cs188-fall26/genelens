import {wheelViewIntent,scenePanViewIntent} from '../shared/navigation-wheel.js';
import {createWheelViewTransaction,sameWheelView} from './wheel-view-transaction.js';

/** DOM ownership/classification only; pending local view state lives in the transaction. */
export function createViewerWheelController({element,readContext,ownsEvent,
 scheduleFrame=callback=>globalThis.requestAnimationFrame(callback),
 cancelFrame=id=>globalThis.cancelAnimationFrame(id)}){
 let active=true;
 const eligible=context=>active&&context?.enabled===true&&!context.blocked&&
  context.current?.()===true&&context.preferences?.current?.()===true;
 const transaction=createWheelViewTransaction({readContext,isEligible:eligible,scheduleFrame,cancelFrame});
 const cancel=transaction.cancel;
 function classify(event,{atlas=false}={}){
  const native=event.nativeEvent||event,context=readContext();
  if(!eligible(context)||!ownsEvent(native,{atlas}))return null;
  const intent=context.preferences.session.classify(native,context.preferences,{
   owner:context.sessionOwner??context.owner,width:element.clientWidth,height:element.clientHeight
  });
  return intent?.kind==='pan'&&(context.supportsPan===false||intent.axis==='y'&&context.supportsPanY===false)?null:intent;
 }
 function wheel(event){
  const native=event.nativeEvent||event;
  if(native.biolensChromosomeZoom){native.preventDefault();native.stopPropagation();return;}
  const intent=classify(native);
  if(!intent){
   const context=readContext();
   if(eligible(context)&&ownsEvent(native,{atlas:false})&&
      context.preferences.session.blocked(native,context.preferences,context.sessionOwner??context.owner)){
    native.preventDefault();native.stopPropagation();
   }
   return;
  }
  const context=readContext();if(!eligible(context))return;
  const base=transaction.baseView(context),projection=context.readProjection?.();
  const projected=context.level==='sequence'&&!sameWheelView(base,context.view)&&projection?
   projection.map(point=>({...point,coordinate:base.center+(point.coordinate-context.view.center)*base.span/context.view.span})):projection;
  const anchor=context.readAnchor?.(native,base);
  const result=intent.kind==='pan'&&typeof context.readPan==='function'?
   scenePanViewIntent({view:base,next:context.readPan(native,intent,base),bounds:context.bounds}):
   wheelViewIntent({intent,view:base,projection:projected,width:element.clientWidth,anchor,
    bounds:context.bounds,strand:context.strand,maxSpan:context.maxSpan});
  native.preventDefault();native.stopPropagation();
  if(result.status==='unavailable'){context.onUnavailable?.(result.reason);return;}
  if(result.status==='noop')return;
  context.takeControl?.();if(!eligible(readContext()))return;
  transaction.enqueue(context,intent.kind,result.view,projection);
 }
 element.addEventListener('wheel',wheel,{passive:false});
 element.addEventListener('blur',cancel);
 return {element,classify,cancel,dispose(){
  active=false;cancel();element.removeEventListener('wheel',wheel);element.removeEventListener('blur',cancel);
 }};
}
