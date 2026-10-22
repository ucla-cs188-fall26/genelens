import {useInsertionEffect,useLayoutEffect,useRef} from 'react';
import {createViewerKeyboardController} from './viewer-keyboard-controller.js';

/** Caller supplies one opaque owner per committed workspace/source/replay epoch. */
export function useViewerKeyboard({elementRef,context,applyView,onUnavailable}) {
  const committed=useRef(null),controller=useRef(null);
  useInsertionEffect(()=>{
    committed.current={context,applyView,onUnavailable};
    // Even an equal-value ABA context retires pending callbacks from its predecessor.
    controller.current?.cancel();
    return()=>{committed.current=null;controller.current?.cancel();};
  },[context,applyView,onUnavailable]);
  useLayoutEffect(()=>{
    // The same object ref can be null during boot and gain/replace its DOM
    // element at a later commit. Reconcile that identity, not only the ref.
    const element=elementRef.current;
    if(controller.current?.element===element)return;
    controller.current?.dispose();controller.current=null;
    if(!element)return;
    const current=createViewerKeyboardController({element,
      readContext:()=>committed.current?.context,
      applyView:(view,owner)=>committed.current?.applyView(view,owner),
      onUnavailable:(reason,owner)=>committed.current?.onUnavailable?.(reason,owner)});
    controller.current={...current,element};
  });
  useLayoutEffect(()=>()=>{
    controller.current?.dispose();controller.current=null;
  },[]);
}
