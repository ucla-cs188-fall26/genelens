// Retained production publisher before literal-clear deduplication. Test oracle.
export function createAutomaticPublisher({setPresentation,transition,readContext}){
  let latest=null,generation=0;
  const compatible=(result,context)=>!result||!!context&&context.historyIndex===null&&result.owner===context.owner&&result.source?.sequence===context.sequence&&result.source?.genome===context.genome&&result.source?.chrom===context.chrom&&result.source?.start===context.start&&result.source?.domain===context.domain&&result.source?.revision===context.revision&&(result.source?.sourceVersion??null)===(context.sourceVersion??null);
  return {
    invalidateDraft(next){
      const context=readContext();
      if(!context||context.historyIndex!==null||context.domain!=='project'||!next||
        ['owner','genome','chrom','start'].some(key=>next[key]!==context[key])||
        typeof next.sequence!=='string'||next.sequence===context.sequence&&next.revision===context.revision)return false;
      // Same-event presentation invalidation, without deleting historical output
      // or speculatively changing the last committed publication context.
      ++generation;setPresentation(null);return true;
    },
    publish(result,status){
      const context=readContext();
      if(!compatible(result,context))return;
      latest=result;const token=++generation;
      const apply=()=>setPresentation(previous=>token===generation&&compatible(result,readContext())?result:previous);
      if(result&&status==='ready')transition(apply);else apply();
    },
    reconcileContext(){
      // React may reuse an eagerly evaluated updater during a rebase. An
      // explicit urgent clear must supersede that queued presentation too.
      if(latest&&!compatible(latest,readContext())){
        ++generation;
        setPresentation(previous=>previous&&!compatible(previous,readContext())?null:previous);
      }
    },
    getLatest(owner){return latest?.owner===owner?latest:null;},
    getActive(owner){return latest?.owner===owner&&compatible(latest,readContext())?latest:null;}
  };
}
