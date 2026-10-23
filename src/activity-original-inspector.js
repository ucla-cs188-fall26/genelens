const kinds=['models','jobs','similarity','computations'];
const nonempty=value=>typeof value==='string'&&value.length>0;
const identity=['id','workspaceId','userId','action','provider'];

// Read-only original observation. The caller supplies committed authority, not
// arbitrary record payloads; no provider execution or scientific draft writes.
export function createActivityOriginalInspector({readContext,request,onState,exportText}){
  let serial=0,disposed=false,captured=null,flight=null;
  const context=()=>{try{return readContext();}catch{return null;}};
  const admitted=c=>c?.available===true&&nonempty(c.actorId)&&nonempty(c.workspaceId)&&c.owner!=null&&c.actorEpoch!=null;
  const owns=(c,token)=>{
    const now=context();return !disposed&&serial===token&&admitted(now)&&now.owner===c.owner&&now.actorId===c.actorId&&now.actorEpoch===c.actorEpoch&&now.workspaceId===c.workspaceId;
  };
  function retire(){serial++;captured=null;flight?.abort();flight=null;}
  function publish(state){if(!disposed)onState(state);}
  async function inspect(selection){
    retire();const token=serial,c=context();
    if(disposed)return false;
    const unavailable=message=>{if(owns(c,token))publish({status:'unavailable',selection,message});return false;};
    if(!admitted(c)){publish({status:'unavailable',message:'Verified account and workspace are required.'});return false;}
    if(!kinds.includes(selection?.kind)||!nonempty(selection?.id))return unavailable('Original job identity is unavailable.');
    const chosen={kind:selection.kind,id:selection.id};
    const matches=(Array.isArray(c.snapshot?.[chosen.kind])?c.snapshot[chosen.kind]:[]).filter(record=>record?.id===chosen.id);
    if(matches.length!==1)return unavailable('Original job is absent or ambiguous in the current owned monitor.');
    publish({status:'loading',selection:chosen});
    if(!owns(c,token))return false;
    try{
      // API/monitor records are JSON. Capture exactly one original observation,
      // not the whole monitor or a reference to a later mutable arrival.
      const summary=JSON.parse(JSON.stringify(matches[0]));let record=summary;
      if(chosen.kind==='computations'){
        if(!identity.every(key=>nonempty(summary[key]))||summary.userId!==c.actorId||summary.workspaceId!==c.workspaceId)return unavailable('Original computation summary ownership is incomplete.');
        const controller=new AbortController();flight=controller;
        record=await request(`/workspaces/${encodeURIComponent(c.workspaceId)}/computation-runs/${encodeURIComponent(chosen.id)}`,undefined,{signal:controller.signal});
        if(!owns(c,token))return false;
        if(!identity.every(key=>record?.[key]===summary[key]))return unavailable('Original computation identity does not match the selected account, workspace and run.');
      }
      if(!owns(c,token))return false;
      const raw=JSON.stringify(record,null,2);
      if(typeof raw!=='string')throw Error('Original record cannot be serialized completely.');
      const view={status:'ready',selection:chosen,preview:raw.slice(0,8192),totalCharacters:raw.length,truncated:raw.length>8192};
      captured={context:c,token,raw,selection:chosen,view};
      publish(view);
      return true;
    }catch(error){return unavailable(error?.message||'Original record could not be inspected.');}
    finally{if(serial===token)flight=null;}
  }
  return {inspect,
    exportOriginal(expectedView){
      const value=captured;if(!value||expectedView!==undefined&&expectedView!==value.view||!owns(value.context,value.token))return false;
      try{exportText(`biolens-original-${value.selection.kind}-${encodeURIComponent(value.selection.id)}.json`,value.raw);return true;}
      catch(error){publish({status:'unavailable',selection:value.selection,message:error?.message||'Original export failed.'});return false;}
    },
    clear(){retire();publish({status:'idle'});},
    dispose(){if(disposed)return;disposed=true;retire();}
  };
}
