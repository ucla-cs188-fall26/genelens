import {createKeyboardPublicationTask} from './keyboard-publication-task.js';
import {genomeControlOwnsInput} from '../shared/genome-input-ownership.js';
import {keyboardViewIntent} from '../shared/viewer-navigation.js';

const arrows=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown']);
const sameView=(a,b)=>a?.center===b?.center&&a?.span===b?.span;
/** Scene-local only. readContext MUST expose committed ownership, not render refs. */
export function createViewerKeyboardController({element,readContext,applyView,onUnavailable=()=>{},scheduleFrame=callback=>globalThis.requestAnimationFrame(callback),cancelFrame=id=>globalThis.cancelAnimationFrame(id)}) {
  let active=true,pending=null,frame=null,generation=0;
  const publication=createKeyboardPublicationTask({scheduleFrame,cancelFrame});
  function cancel(){generation++;pending=null;if(frame!==null)publication.cancel(frame);frame=null;}
  function eligible(context){return active&&context?.enabled===true&&!context.modal&&!context.gestureActive;}
  function flush(){
    frame=null;const work=pending;pending=null;
    if(!work)return;
    const current=readContext();
    if(!eligible(current)||current.owner!==work.owner||!sameView(current.view,work.initial))return;
    // A camera orientation change must not apply a queued screen-direction pan.
    if(work.horizontal){
      const old=work.projection,now=current.readProjection?.();
      if(!old||!now||old.length!==now.length||old.some((point,index)=>point.x!==now[index].x||point.y!==now[index].y||point.coordinate!==now[index].coordinate))return;
    }
    applyView(work.view,current);
  }
  function keydown(event){
    if(!arrows.has(event.key)||event.defaultPrevented||event.isComposing||event.keyCode===229||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||genomeControlOwnsInput(event,element))return;
    if(element.ownerDocument.activeElement!==element)return;
    const context=readContext();if(!eligible(context))return;
    if(event.key==='ArrowUp'&&context.openPointerChromosome?.()===true){cancel();event.preventDefault();return;}
    if(pending&&(pending.owner!==context.owner||!sameView(pending.initial,context.view)))cancel();
    const projection=context.readProjection?.();
    const intent=keyboardViewIntent({key:event.key,view:pending?.view||context.view,projection,anchor:context.anchor,bounds:context.bounds});
    event.preventDefault();
    if(intent.status==='unavailable'){onUnavailable(intent.reason,context);return;}
    if(intent.status==='noop')return;context.takeControl?.();
    pending={owner:context.owner,initial:context.view,view:intent.view,projection,repeated:!!pending?.repeated||!!event.repeat,horizontal:!!pending?.horizontal||event.key==='ArrowLeft'||event.key==='ArrowRight'};
    if(frame===null){const ticket=generation;frame=publication.request(()=>{if(ticket===generation)flush();});}
  }
  function pointerdown(event){
    // A physical pointer is already active at window capture. It may focus its
    // own viewer; only navigation, not focus, is blocked until gesture release.
    const context=readContext();
    if(event.button!==0||genomeControlOwnsInput(event,element)||!active||context?.enabled!==true||context.modal)return;
    if(event.target!==element&&event.target?.tagName!=='CANVAS')return;
    element.focus({preventScroll:true});
  }
  const keyup=event=>{if(arrows.has(event.key)&&pending?.repeated)cancel();};
  element.addEventListener('keydown',keydown);
  element.addEventListener('keyup',keyup);
  element.addEventListener('pointerdown',pointerdown,true);
  element.addEventListener('blur',cancel);
  return {cancel,dispose(){active=false;cancel();publication.dispose();element.removeEventListener('keydown',keydown);element.removeEventListener('keyup',keyup);element.removeEventListener('pointerdown',pointerdown,true);element.removeEventListener('blur',cancel);}};
}
