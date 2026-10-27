export const toolFieldScope=(panel,kind)=>`${panel}:tool:${kind}`;
const initialOrigins=new WeakMap();
export function createToolOwnerGuard(owner){return {owner,mounted:false,mount(){this.mounted=true;},unmount(){this.mounted=false;},matches(candidate){return this.mounted&&this.owner===candidate;}};}
/** Legacy panel-wide data belongs only to the tool active at migration time. */
export function acquireToolField(store,workspaceId,panel,kind,field,initial){
  const migration=store.acquire(workspaceId,`${panel}:tool-migration`,'kind',kind);
  let initialOrigin=null;
  const entry=store.acquire(workspaceId,toolFieldScope(panel,kind),field,()=>{
    if(store.value(migration)!==kind){initialOrigin='default';return typeof initial==='function'?initial():initial;}
    const legacy=store.acquire(workspaceId,panel,field,initial);initialOrigin=legacy.saved||legacy.storageError||legacy.legacyQuarantined?'unclassified':'default';return store.value(legacy);
  });
  if(initialOrigin)initialOrigins.set(entry,initialOrigin);
  return {entry,migration,initialOrigin:initialOrigins.get(entry)??'unclassified'};
}
export function writeToolFields(store,workspaceId,panel,kind,patch){
  for(const [field,value] of Object.entries(patch))store.set(store.acquire(workspaceId,toolFieldScope(panel,kind),field,value),value);
}
