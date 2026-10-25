import React,{useMemo,useState} from 'react';
import Modal from './WorkspaceModal.jsx';
import {workspaceExportGroups} from '../shared/workspace-export-catalog.js';

export default function WorkspaceExportDialog({snapshot,available,busy=false,phase,rowStatus,onExport,onClose}){
 const [group,setGroup]=useState('Workspace'),[page,setPage]=useState(0),[selected,setSelected]=useState(null);
 const rows=snapshot.rows.filter(row=>row.group===group),last=Math.max(0,Math.ceil(rows.length/25)-1),shownPage=Math.min(page,last),choice=snapshot.rows.includes(selected)?selected:null;
 const pending=busy||phase?.status==='preparing';
 const review=useMemo(()=>{try{return choice?.review?.()??null;}catch{return {error:'The omission inventory could not be prepared. Reopen Export before downloading.'};}},[choice]);
 const [omissionPage,setOmissionPage]=useState({choice:null,page:0});
 const omissions=review?.omissions||[],omissionLast=Math.max(0,Math.ceil(omissions.length/25)-1),omissionIndex=omissionPage.choice===choice?Math.min(omissionPage.page,omissionLast):0;
 const status=choice?(rowStatus?.(choice)??{enabled:choice.enabled!==false,reason:choice.reason}):null;
 const version=choice?.scope?.sourceVersion,versionLabel=typeof version==='string'||typeof version==='number'&&Number.isFinite(version)?String(version):version==null?'Not recorded; inspect original source fields in the artifact':'Advanced declared value retained in the artifact';
 return <Modal title="Export" onClose={onClose}>
  <p>{snapshot.label}</p>
  <div role="group" aria-label="Export category">{workspaceExportGroups.map(name=><button key={name} aria-pressed={group===name} onClick={()=>{setGroup(name);setPage(0);setSelected(null);}}>{name}</button>)}</div>
  {!available&&<p role="status">This export snapshot is out of date. Close Export and reopen it for the current document.</p>}
  {busy&&phase?.status!=='preparing'&&<p role="status">An earlier export is still finishing. You can inspect this snapshot while it settles.</p>}
  <p>{rows.length} available artifact {rows.length===1?'choice':'choices'} in {group}.</p>
  {!rows.length&&<p>{snapshot.emptyReasons?.[group]||'There are no recorded artifacts in this category for this snapshot.'}</p>}
  <ul>{rows.slice(shownPage*25,shownPage*25+25).map(row=><li key={row.id}><button aria-pressed={choice===row} onClick={()=>{setSelected(row);setOmissionPage({choice:row,page:0});}}>{row.label}</button><small> {row.format}</small></li>)}</ul>
  {rows.length>25&&<div role="group" aria-label="Export artifact pages"><button disabled={shownPage===0} onClick={()=>setPage(shownPage-1)}>Previous artifacts</button><span>Page {shownPage+1} of {last+1}</span><button disabled={shownPage===last} onClick={()=>setPage(shownPage+1)}>Next artifacts</button></div>}
  {choice&&<section aria-label="Export scope"><h3>{choice.label}</h3><p>{choice.description}</p>
   {choice.scope&&<dl><dt>Viewed document revision</dt><dd>{choice.scope.revision??'Not recorded'}</dd><dt>Assembly / construct</dt><dd>{choice.scope.assembly??'Not recorded'}</dd><dt>Contig</dt><dd>{choice.scope.contig??'Not recorded'}</dd>
    {choice.scope.domain==='working-construct'?<><dt>Working DNA length</dt><dd>{choice.scope.length} bases</dd><dt>Recorded window anchor (zero-based)</dt><dd>{choice.scope.start??'Not recorded'}</dd></>:<><dt>Coordinate domain</dt><dd>{choice.scope.domain}</dd>{choice.scope.boundary?<><dt>Original supplied boundary</dt><dd>{choice.scope.start===0?'Before base 1':`Between bases ${choice.scope.start} and ${choice.scope.start+1}`}</dd></>:<><dt>Original supplied interval (first–last base)</dt><dd>{choice.scope.start+1}–{choice.scope.end}</dd></>}<dt>Declared source version</dt><dd>{versionLabel}</dd></>}
   </dl>}{choice.scopeReason&&<p>{choice.scopeReason} Original supplied fields remain in the artifact.</p>}
   <p>Format: {choice.format}. File: {choice.filename}.</p>{status.reason&&<p role="status">{status.reason}</p>}
   {review?.kind==='vcf'&&<section aria-label="VCF compatibility review">{review.error?<p role="status">{review.error}</p>:<p>{review.hasDifference?'Compatible with the original single-allele exporter.':'No working-copy difference: the VCF contains headers with no variant rows.'} This check establishes export compatibility, not biological validity or a sample genotype.</p>}</section>}
   {review&&review.kind!=='vcf'&&<section aria-label="BED omission review">{review.error?<p role="alert">{review.error}</p>:<>
    <p>{omissions.length} of {review.total} annotation occurrences omitted from BED. Rich note and sketch metadata is not preserved by BED. The workspace archive retains original annotations.</p>
    <ol>{omissions.slice(omissionIndex*25,omissionIndex*25+25).map(item=><li key={item.index}>Annotation {item.index+1}: {String(item.annotation.label||item.annotation.id||'Unnamed annotation')} — {item.reason}</li>)}</ol>
    {omissions.length>25&&<div role="group" aria-label="BED omission pages"><button disabled={omissionIndex===0} onClick={()=>setOmissionPage({choice,page:omissionIndex-1})}>Previous omissions</button><span>Page {omissionIndex+1} of {omissionLast+1}</span><button disabled={omissionIndex===omissionLast} onClick={()=>setOmissionPage({choice,page:omissionIndex+1})}>Next omissions</button></div>}
   </>}</section>}
   <button disabled={!available||pending||!status.enabled||!!review?.error} onClick={()=>onExport(choice)}>{pending?'Preparing export…':'Download selected artifact'}</button>
  </section>}
  {phase&&<p role={phase.status==='failed'?'alert':'status'}>{phase.message}</p>}
 </Modal>;
}
