/** Native-offset geometry only. No focus, selection, input or genomic writes. */
export async function revealNativeOffset(node,target,{isCurrent,signal}={}){
  const doc=node?.ownerDocument??globalThis.document;
  const view=doc?.defaultView??globalThis;
  const started=view.performance.now();
  const observations=[];
  let writes=0,content=null,frame=null,timer=null,rejectFrame=null,stopped=null;
  if(!node||!doc)return {revealed:false,target,reason:'native-node-unavailable',hitTests:0,scrollWrites:0,observations};
  const original={value:node.value,start:node.selectionStart,end:node.selectionEnd,
    direction:node.selectionDirection,active:doc.activeElement};
  let expectedScroll=node.scrollTop,writingScroll=false;
  const error=reason=>new Error(reason);
  let rejectStop;
  const interruption=new Promise((_,reject)=>{rejectStop=reject;});
  function stop(reason){
    if(stopped)return;
    stopped=reason;
    if(frame!==null){view.cancelAnimationFrame(frame);frame=null;}
    if(rejectFrame){rejectFrame(error(reason));rejectFrame=null;}
    rejectStop(error(reason));
  }
  const abort=()=>stop('cancelled');
  const scrolled=()=>{if(!writingScroll&&node.scrollTop!==expectedScroll)stop('native-scroll-changed');};
  function guard(){
    if(stopped)throw error(stopped);
    if(signal?.aborted)throw error('cancelled');
    if(view.performance.now()-started>=5000)throw error('deadline');
    if(!node.isConnected||typeof isCurrent!=='function'||!isCurrent()
      ||node.value!==original.value||node.selectionStart!==original.start
      ||node.selectionEnd!==original.end||node.selectionDirection!==original.direction
      ||doc.activeElement!==original.active)throw error('owner-or-native-state-changed');
    if(node.scrollTop!==expectedScroll)throw error('native-scroll-changed');
  }
  function bounds(){
    guard();
    const box=node.getBoundingClientRect(),style=view.getComputedStyle(node);
    const padding=['paddingLeft','paddingRight','paddingTop','paddingBottom'].map(key=>Number.parseFloat(style[key]));
    if(!padding.every(Number.isFinite))throw error('invalid-padding');
    const [left,right,top,bottom]=padding;
    content={left:box.left+node.clientLeft+left,right:box.left+node.clientLeft+node.clientWidth-right,
      top:box.top+node.clientTop+top,bottom:box.top+node.clientTop+node.clientHeight-bottom};
    if(!Object.values(content).every(Number.isFinite)||content.right-content.left<=2||content.bottom-content.top<=2)
      throw error('empty-content-box');
    return content;
  }
  function hit(x,y){
    guard();
    if(observations.length>=256)throw error('hit-test-budget');
    const position=doc.caretPositionFromPoint?.(x,y),rect=position?.getClientRect?.();
    const sample={x,y,scrollTop:node.scrollTop,offset:position?.offset??null,nodeIsTextarea:position?.offsetNode===node,
      rect:rect?{left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:rect.width,height:rect.height}:null};
    observations.push(sample);
    if(!sample.nodeIsTextarea||!Number.isInteger(sample.offset)||sample.offset<0||sample.offset>original.value.length
      ||!rect||!Object.values(sample.rect).every(Number.isFinite))throw error('unsupported-native-caret');
    return sample;
  }
  function row(y){
    const box=bounds(),first=hit(box.left+1,y),last=hit(box.right-1,y);
    if(first.offset>last.offset)throw error('nonmonotonic-native-row');
    return {first,last};
  }
  async function scroll(top){
    guard();
    if(writes>=22)throw error('scroll-budget');
    writes++;writingScroll=true;
    try{node.scrollTop=top;expectedScroll=node.scrollTop;}
    finally{writingScroll=false;}
    await new Promise((resolve,reject)=>{
      rejectFrame=reject;
      frame=view.requestAnimationFrame(()=>{frame=null;rejectFrame=null;resolve();});
    });
    guard();
  }
  function locate(){
    const box=bounds();let low=box.top+1,high=box.bottom-1,chosen=null;
    for(let round=0;round<16;round++){
      const y=(low+high)/2,sample=row(y);
      if(target<sample.first.offset)high=y;
      else if(target>sample.last.offset)low=y;
      else{chosen={y,...sample};break;}
    }
    if(!chosen)return null;
    for(const edge of [chosen.first,chosen.last])if(edge.offset===target)return edge;
    let left=box.left+1,right=box.right-1;
    for(let round=0;round<24;round++){
      const x=(left+right)/2,sample=hit(x,chosen.y);
      if(sample.offset===target)return sample;
      if(sample.offset<target)left=x;else right=x;
    }
    return null;
  }
  async function search(){
    guard();
    if(!Number.isInteger(target)||target<0||target>original.value.length)throw error('invalid-target');
    let low=0,high=Math.max(0,node.scrollHeight-node.clientHeight);
    if(!Number.isFinite(high)||!Number.isFinite(expectedScroll))throw error('invalid-native-scroll');
    for(let round=0;round<20;round++){
      const box=bounds(),first=row(box.top+1).first,last=row(box.bottom-1).last;
      if(first.offset>last.offset)throw error('nonmonotonic-visible-span');
      if(target>=first.offset&&target<=last.offset){
        const caret=locate();if(!caret)throw error('exact-native-offset-not-found');
        bounds();
        if(caret.rect.top<content.top||caret.rect.bottom>content.bottom){
          if(caret.rect.height>content.bottom-content.top)throw error('native-caret-not-fully-visible');
          // An observed row can straddle the padding edge. Align the actual
          // native rect, then re-observe exact offset and ownership next frame.
          const delta=caret.rect.top<content.top?caret.rect.top-content.top:caret.rect.bottom-content.bottom;
          const next=Math.max(0,Math.min(node.scrollHeight-node.clientHeight,node.scrollTop+delta));
          if(next===node.scrollTop)throw error('native-caret-not-fully-visible');
          await scroll(next);continue;
        }
        guard();return {revealed:true,target,caret,content};
      }
      const previous=node.scrollTop;
      if(target<first.offset)high=previous;else low=previous;
      const next=round===0?(target<first.offset?low:high):(low+high)/2;
      if(next===previous)throw error('scroll-search-stalled');
      await scroll(next);
    }
    throw error('scroll-search-budget');
  }
  try{
    signal?.addEventListener('abort',abort,{once:true});
    node.addEventListener?.('scroll',scrolled,{passive:true});
    timer=view.setTimeout(()=>stop('deadline'),5000);
    const result=await Promise.race([search(),interruption]);
    return {...result,hitTests:observations.length,scrollWrites:writes,observations};
  }catch(failure){
    return {revealed:false,target,reason:failure?.message??'native-reveal-failed',content,hitTests:observations.length,scrollWrites:writes,observations};
  }finally{
    signal?.removeEventListener('abort',abort);node.removeEventListener?.('scroll',scrolled);view.clearTimeout(timer);
    if(frame!==null)view.cancelAnimationFrame(frame);
    frame=null;rejectFrame=null;
  }
}
