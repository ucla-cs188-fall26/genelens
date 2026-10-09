/** Per-root demand-loop continuity, not an elapsed-time guess.
 * Fiber invokes after-effects after every root's useFrame/render and after
 * decrementing internal.frames. A later useFrame subscriber can therefore
 * request continuation without being missed by this observer's earlier call.
 */
export function createDemandFrameSampler({readRoot,subscribeAfter,isHidden=()=>false}) {
  let previous=null,continuing=false,rendered=false,disposed=false;
  const reset=()=>{previous=null;continuing=false;rendered=false;};
  const unsubscribe=subscribeAfter(()=>{
    if(disposed)return;
    const root=readRoot();
    const scheduled=rendered&&!isHidden()&&root?.internal?.active&&!root?.gl?.xr?.isPresenting&&
      (root.frameloop==='always'||root.frameloop==='demand'&&root.internal.frames>0);
    rendered=false;continuing=!!scheduled;
    if(!scheduled)previous=null;
  });
  return {
    frame(now,{active=true,hidden=isHidden()}={}) {
      if(disposed)return null;
      if(!active||hidden||!Number.isFinite(now)){reset();return null;}
      rendered=true;
      const interval=continuing&&previous!==null&&now>previous?now-previous:null;
      previous=now;
      // Consume continuity once. Only the after-effect can authorize the next
      // sample; repeated callbacks without that boundary cannot invent load.
      continuing=false;
      return interval;
    },
    reset,
    dispose(){if(disposed)return;disposed=true;reset();unsubscribe();},
  };
}
