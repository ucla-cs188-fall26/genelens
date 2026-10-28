import {useEffect,useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {createWorkspacePublicationController} from './workspace-publication-controller.js';

// One committed App mount owns aggregate capacity, independently of biological
// authority. Explicit null resources mean pending; callers must never substitute
// an ungoverned request path while this owner is unavailable.
export function useRuntimeResourceOwner({authority,policyName,workspaceRefs,preparationSupport=false}){
 const policy=useMemo(()=>evidenceRuntimePolicy(policyName),[policyName]);
 const publication=useMemo(()=>workspaceRefs?createWorkspacePublicationController({...workspaceRefs,policy:policy.evidence}):null,[workspaceRefs?.authRef,workspaceRefs?.statusRef,workspaceRefs?.workRef,workspaceRefs?.loadRef,policy]);
 useLayoutEffect(()=>{publication?.reconcilePendingActions();});
 const actorId=authority?.actorId,sessionToken=authority?.sessionToken,readCurrent=authority?.isCurrent;
 const prepares=preparationSupport===true,lifetime=useMemo(()=>({}),[authority,actorId,sessionToken,readCurrent,policy,prepares]),committed=useRef(null);
 useInsertionEffect(()=>{committed.current=lifetime;return()=>{if(committed.current===lifetime)committed.current=null;};},[lifetime]);
 const [parent,setParent]=useState(null),[children,setChildren]=useState(null);
 useEffect(()=>{
  const governor=createEvidenceResourceGovernor(policy.aggregate),owner={policy,governor};setParent(owner);
  return()=>governor.dispose();
 },[policy]);
 useEffect(()=>()=>publication?.retire(),[publication]);
 useEffect(()=>{if(publication&&parent?.policy===policy)return publication.bindGovernor(parent.governor);},[publication,parent,policy]);
 const current=()=>{try{return committed.current===lifetime&&authority?.actorId===actorId&&authority?.sessionToken===sessionToken&&authority?.isCurrent===readCurrent&&typeof actorId==='string'&&actorId.length>0&&sessionToken&&typeof sessionToken==='object'&&readCurrent()===true;}catch{return false;}};
 useEffect(()=>{
  if(parent?.policy!==policy||!current())return;
  const ledgers=[];let live=true;
  try{
   const make=capacity=>{const ledger=createGovernedEvidenceResourceLedger({governor:parent.governor,actorId,sessionToken,isCurrent:()=>live&&current(),capacity:capacity.capacity,foregroundReserve:capacity.foregroundReserve,...(capacity.structureReserve===undefined?{}:{structureReserve:capacity.structureReserve})});ledgers.push(ledger);return ledger;};
   const evidence={...policy.evidence,...(prepares?{preparationSupport:true}:{}),ledger:make(policy.evidence)},reference={...policy.reference,ledger:make(policy.reference)};
   setChildren({lifetime,parent,evidence,reference});
  }catch{setChildren({lifetime,parent,error:true});}
  return()=>{live=false;for(const ledger of ledgers)ledger.dispose();};
 },[parent,lifetime]);
 const ready=children?.lifetime===lifetime&&children.parent===parent&&!children.error&&current();
 return {status:ready?'ready':children?.lifetime===lifetime&&children.error?'unavailable':'waiting',evidence:ready?children.evidence:null,reference:ready?children.reference:null,governor:parent?.policy===policy?parent.governor:null,workspace:publication,isCurrent:()=>ready&&current()};
}
