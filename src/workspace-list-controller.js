/** Fresh render captures, one canonical actor/request authority shared by callers. */
export function createWorkspaceListController({user,statusIdentity,workspaceListRequest,api,setWorkspaces,fail}){
  async function fetchWorkspaceList(actor,{reportError=false}={}){
    if(!actor||statusIdentity.current?.userId!==actor)return null;
    const request={actor};workspaceListRequest.current=request;
    const owns=()=>workspaceListRequest.current===request&&statusIdentity.current?.userId===actor;
    try{
      const list=await api('/workspaces');
      if(!owns())return null;
      setWorkspaces(list);return list;
    }catch(error){
      if(!owns())return null;
      if(reportError){fail(error.message);return null;}
      throw error;
    }
  }
  async function refreshList() {
    // React passes an onFocus event: it is deliberately not an owner argument.
    return fetchWorkspaceList(user?.id,{reportError:true});
  }
  return {fetchWorkspaceList,refreshList};
}
