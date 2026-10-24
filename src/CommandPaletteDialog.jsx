import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import Modal from './WorkspaceModal.jsx';
import {searchWorkspaceCommands,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';

function SourceIdentityDetails({command}){
 const [open,setOpen]=useState(false);
 return <details data-command-source-details={command.id} onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>Source identity details · {command.sourcePresentation.qualifier}</summary>
  {open&&<dl data-command-source-fields={command.id} tabIndex={0} aria-label={`Full source identity · ${command.label}`} className="command-source-fields">{command.sourcePresentation.fields.map((field,index)=><div key={index}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}</dl>}
 </details>;
}

export default function CommandPaletteDialog({onClose,onTutorial,onLayout,onSearch,onBrowser,onAnnotations,context={},handlers={},readContext,readHandlers,initialQuery=''}) {
 const [query,setQuery]=useState(initialQuery),[active,setActive]=useState(-1),[message,setMessage]=useState('');
 const legacy=useMemo(()=>Object.fromEntries([['help.tutorial',onTutorial],['layout.studio',onLayout?()=>onLayout('studio'):null],['layout.immersive',onLayout?()=>onLayout('immersive'):null],['view.search',onSearch],['view.dock',onBrowser],['annotations.open',onAnnotations]].filter(([,handler])=>typeof handler==='function')),[onTutorial,onLayout,onSearch,onBrowser,onAnnotations]);
 const current=useRef(null),items=useRef([]);
 useLayoutEffect(()=>{const token={context,handlers:{...legacy,...handlers},readContext,readHandlers};current.current=token;return()=>{if(current.current===token)current.current=null;};},[context,handlers,legacy,readContext,readHandlers]);
 const results=searchWorkspaceCommands(query,context,{...legacy,...handlers}),index=Math.min(active,Math.max(0,results.length-1)),renderedOwner=context.ownerToken,profileSummary=results.profileSummary,profileNotice=profileSummary?.matching>profileSummary?.shown?` Showing ${profileSummary.shown} of ${profileSummary.matching} matching verified profile destinations. Refine the matrix ID or name to reach every match.`:'',overlaySummary=results.overlaySummary,overlayNotice=overlaySummary?.matching>overlaySummary?.shown?` Showing ${overlaySummary.shown} of ${overlaySummary.matching} matching saved overlay destinations. Refine the exact overlay key or source identity to reach every match.`:'';
 useLayoutEffect(()=>{items.current[index]?.scrollIntoView?.({block:'nearest'});},[index,query]);
 function invoke(id){const committed=current.current;if(!committed)return;const result=dispatchWorkspaceCommand(id,{expectedOwner:renderedOwner,readContext:()=>committed.readContext?.()||committed.context,readHandlers:()=>({...committed.handlers,...committed.readHandlers?.()})});if(!result.executed)setMessage(result.reason);}
 return <Modal title="Command palette" onClose={onClose}>
  <label>Search commands<input autoFocus type="search" value={query} onChange={event=>{setQuery(event.target.value);setActive(-1);setMessage('');}} onKeyDown={event=>{
   if(event.isComposing||event.nativeEvent?.isComposing||event.keyCode===229)return;
   if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();setActive(value=>!results.length?-1:event.key==='Home'?0:event.key==='End'?results.length-1:value<0?(event.key==='ArrowDown'?0:results.length-1):(Math.min(value,results.length-1)+(event.key==='ArrowDown'?1:-1)+results.length)%results.length);}
   if(event.key==='Enter'&&results[index<0?0:index]){event.preventDefault();invoke(results[index<0?0:index].id);}
  }}/></label>
  <p className="command-palette-status" tabIndex={0} role="status">{message||`${results.length} matching commands.${profileNotice}${overlayNotice}${results.scaleSummary?.matching>results.scaleSummary?.shown?` Showing ${results.scaleSummary.shown} of ${results.scaleSummary.matching} matching signal-scale control destinations. Refine the exact source ID and control name to reach every match.`:''} These are application commands, not genome search results.${results[index]?` Current: ${results[index].label}. ${results[index].disabledReason||''}`:' Enter chooses the first match when none is selected.'}`}</p>
  <div className="command-list" aria-label="Matching commands" style={{maxHeight:'min(440px,55vh)',overflow:'auto'}}>
   {results.map((command,i)=><div key={command.id} className="command-result"><button type="button" data-command-id={command.id} aria-label={command.label} ref={node=>{items.current[i]=node;}} aria-disabled={!command.enabled} aria-current={i===index?'true':undefined} style={i===index?{outline:'2px solid var(--studio-accent,#8bd6ff)',outlineOffset:-2}:undefined} onFocus={()=>setActive(i)} onClick={()=>invoke(command.id)}>
    {command.label}<small style={{display:'block'}}>{command.path}{command.disabledReason?` — ${command.disabledReason}`:''}</small>
   </button>{command.sourcePresentation&&<SourceIdentityDetails command={command}/>}</div>)}
  </div>
 </Modal>;
}
