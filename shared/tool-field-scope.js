export const toolFieldScope=(panel,kind)=>`${panel}:tool:${kind}`;
export function createToolOwnerGuard(owner){return {owner,mounted:false,mount(){this.mounted=true;},unmount(){this.mounted=false;},matches(candidate){return this.mounted&&this.owner===candidate;}};}
/** Legacy panel-wide data belongs only to the tool active at migration time. */
export function acquireToolField(store,workspaceId,panel,kind,field,initial){
  const migration=store.acquire(workspaceId,`${panel}:tool-migration`,'kind',kind);
  const entry=store.acquire(workspaceId,toolFieldScope(panel,kind),field,()=>{
    if(store.value(migration)!==kind)return typeof initial==='function'?initial():initial;
    return store.value(store.acquire(workspaceId,panel,field,initial));
  });
  return {entry,migration};
}
export function writeToolFields(store,workspaceId,panel,kind,patch){
  for(const [field,value] of Object.entries(patch))store.set(store.acquire(workspaceId,toolFieldScope(panel,kind),field,value),value);
}
