import {humanSequenceTarget} from '../shared/human-sequence-target.js';
import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {transcriptChangePresentation} from '../shared/transcript-change-presentation.js';

const PAGE_SIZE=200;
function useInventoryPage(result,context,rows){
  const origin=result.transcript?.origin,transcript=result.transcript?.transcript;
  const owner=useMemo(()=>({}),[result,context,result.transcript,rows,origin?.genome,origin?.chrom,origin?.start,origin?.revision,origin?.transcriptId,transcript?.strand,transcript?.sourceVersion,transcript?.version]);
  const committed=useRef(null),[position,setPosition]=useState({owner,page:0});
  const last=Math.max(0,Math.ceil(rows.length/PAGE_SIZE)-1),page=position.owner===owner?Math.min(position.page,last):0;
  useLayoutEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
  useLayoutEffect(()=>{if(position.owner!==owner||position.page!==page)setPosition({owner,page});},[owner,page,position]);
  const move=next=>{if(committed.current!==owner||!Number.isSafeInteger(next)||next<0||next>last)return;setPosition({owner,page:next});};
  return {page,move,start:page*PAGE_SIZE,shown:rows.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE)};
}
function Controls({inventory,total,label}){
  const {page,start,shown,move}=inventory;
  return <><p>{total?`${start+1}–${start+shown.length}`:'0'} of {total} {label} · {total-shown.length} not shown on this page</p><button disabled={page===0} onClick={()=>move(page-1)}>Previous {label}</button><button disabled={start+shown.length>=total} onClick={()=>move(page+1)}>Next {label}</button></>;
}
export function ResidueMappings({result}){
  const rows=result.transcript.residues,inventory=useInventoryPage(result,result.transcript,rows);
  const baseLabel=(value,missing)=>value===null?missing:value===undefined?'not recorded':humanSequenceTarget(value,value+1)?.firstBase??'unavailable';
  return <><Controls inventory={inventory} total={rows.length} label="residue mappings"/><ol start={inventory.start+1}>{inventory.shown.map(residue=><li key={residue.index}>{residue.index}: {residue.codon} → {residue.aminoAcid} · working sequence-local bases [{residue.bases.map(base=>baseLabel(base.working,'no working coordinate')).join(', ')}] · original source bases [{residue.bases.map(base=>baseLabel(base.source,'no source coordinate')).join(', ')}]<details><summary>Native zero-based residue mapping</summary><p>Working [{residue.bases.map(base=>base.working===null?'null':String(base.working)).join(', ')}] · source [{residue.bases.map(base=>base.source===null?'null':String(base.source)).join(', ')}]</p></details></li>)}</ol></>;
}
export function DraftCodonChanges({result}){
  const rows=result.consequences.changes,inventory=useInventoryPage(result,result.consequences,rows);
  return <><Controls inventory={inventory} total={rows.length} label="draft codon changes"/><ul>{inventory.shown.map((change,index)=>{const presentation=transcriptChangePresentation(change,inventory.start+index);return <li key={presentation.key}>{presentation.label}: {change.before||'—'} ({change.beforeAminoAcid||'—'}) → {change.after||'—'} ({change.afterAminoAcid||'—'}) · {change.type}</li>;})}</ul></>;
}
