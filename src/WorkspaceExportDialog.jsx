import React,{useState} from 'react';
import Modal from './WorkspaceModal.jsx';
import {workspaceExportGroups} from '../shared/workspace-export-catalog.js';

export default function WorkspaceExportDialog({snapshot,available,busy=false,phase,rowStatus,onExport,onClose}){
 const [group,setGroup]=useState('Workspace'),[page,setPage]=useState(0),[selected,setSelected]=useState(null);
 const rows=snapshot.rows.filter(row=>row.group===group),last=Math.max(0,Math.ceil(rows.length/25)-1),shownPage=Math.min(page,last),choice=snapshot.rows.includes(selected)?selected:null;
 const pending=busy||phase?.status==='preparing';
 const status=choice?(rowStatus?.(choice)??{enabled:choice.enabled!==false,reason:choice.reason}):null;
 return <Modal title="Export" onClose={onClose}>
  <p>{snapshot.label}</p>
  <div role="group" aria-label="Export category">{workspaceExportGroups.map(name=><button key={name} aria-pressed={group===name} onClick={()=>{setGroup(name);setPage(0);setSelected(null);}}>{name}</button>)}</div>
  {!available&&<p role="status">This export snapshot is out of date. Close Export and reopen it for the current document.</p>}
  {busy&&phase?.status!=='preparing'&&<p role="status">An earlier export is still finishing. You can inspect this snapshot while it settles.</p>}
  <p>{rows.length} available artifact {rows.length===1?'choice':'choices'} in {group}.</p>
  {!rows.length&&<p>{snapshot.emptyReasons?.[group]||'There are no recorded artifacts in this category for this snapshot.'}</p>}
  <ul>{rows.slice(shownPage*25,shownPage*25+25).map(row=><li key={row.id}><button aria-pressed={choice===row} onClick={()=>setSelected(row)}>{row.label}</button><small> {row.format}</small></li>)}</ul>
  {rows.length>25&&<div role="group" aria-label="Export artifact pages"><button disabled={shownPage===0} onClick={()=>setPage(shownPage-1)}>Previous artifacts</button><span>Page {shownPage+1} of {last+1}</span><button disabled={shownPage===last} onClick={()=>setPage(shownPage+1)}>Next artifacts</button></div>}
  {choice&&<section aria-label="Export scope"><h3>{choice.label}</h3><p>{choice.description}</p><p>Format: {choice.format}. File: {choice.filename}.</p>{status.reason&&<p role="status">{status.reason}</p>}
   <button disabled={!available||pending||!status.enabled} onClick={()=>onExport(choice)}>{pending?'Preparing export…':'Download selected artifact'}</button>
  </section>}
  {phase&&<p role={phase.status==='failed'?'alert':'status'}>{phase.message}</p>}
 </Modal>;
}
