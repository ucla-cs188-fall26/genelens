import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';

/** Saved viewport ink is not a genomic/locus annotation or an in-progress draft. */
export default function ViewportInkList({annotations=[],workspaceId,userId,isLive=true,readOnly=false,onRemove,onError}){
  const owner=useRef(null),latest=useRef(null),context=[workspaceId,userId,isLive,readOnly];
  if(!owner.current||context.some((value,index)=>!Object.is(value,owner.current.context[index])))owner.current={context};
  const token=owner.current,[pagination,setPagination]=useState(()=>({owner:token,page:0}));
  latest.current={token,ids:new Set(annotations.map(item=>item.id)),onRemove,onError,isLive,readOnly};
  useLayoutEffect(()=>{owner.current=token;return()=>{if(owner.current===token)owner.current=null;};},[token]);
  const lastPage=Math.max(0,Math.ceil(annotations.length/6)-1),page=pagination.owner===token?Math.min(lastPage,pagination.page):0;
  useEffect(()=>{if(pagination.owner!==token||pagination.page!==page)setPagination({owner:token,page});},[token,page,pagination]);
  const current=()=>owner.current===token&&latest.current?.token===token;
  const remove=async id=>{
    const active=latest.current;if(!current()||!active.isLive||active.readOnly||!active.ids.has(id))return;
    try{await active.onRemove?.(id);}catch(error){if(current())latest.current.onError?.(error.message||String(error));}
  };
  const changePage=next=>{if(current())setPagination({owner:token,page:Math.max(0,Math.min(lastPage,next))});};
  const items=[...annotations].reverse().slice(page*6,page*6+6);
  return <section aria-label="Saved viewport ink" style={{maxHeight:'min(35vh,300px)',overflowY:'auto',overflowWrap:'anywhere',minWidth:0}}>
    <small>{annotations.length} saved viewport annotation{annotations.length===1?'':'s'} · newest first · Page {page+1} of {lastPage+1}. These are view-bound marks, not genomic intervals.</small>
    {!items.length&&<p>No saved viewport ink.</p>}
    <ul>{items.map(ink=><li key={ink.id}><button type="button" aria-label={`Remove freeform annotation ${ink.id}`} disabled={!isLive||readOnly} onClick={()=>remove(ink.id)}>Remove {ink.label||'ink stroke'}</button><small>{ink.id}{ink.anchor?` · ${ink.anchor.genome} ${ink.anchor.chrom} · ${ink.anchor.sceneLevel} view · center ${ink.anchor.center}, span ${ink.anchor.span} bp`:''}</small></li>)}</ul>
    {annotations.length>6&&<div><button type="button" disabled={page===0} onClick={()=>changePage(page-1)}>Newer viewport annotations</button><button type="button" disabled={page===lastPage} onClick={()=>changePage(page+1)}>Older viewport annotations</button></div>}
  </section>;
}
