import React, { useEffect, useInsertionEffect, useLayoutEffect, useRef, useState, useMemo,useSyncExternalStore } from "react";
import { api, download } from "./api.js";
import { buildAlphaFold3, safeStructureUrl } from "../shared/alphafold.js";
import { useWorkspaceJobs, workspaceJobs } from './use-workspace-jobs.js';
import JobMonitoringControls from './JobMonitoringControls.jsx';
import { useWorkspaceField,writeWorkspaceToolUserDraft,writeWorkspaceToolDerivedDraft } from './use-workspace-field.js';
import ComputationPolicyControls from './ComputationPolicyControls.jsx';
import { useSubmissionIdentity } from './use-submission-identity.js';
import ToolDraftStatus from './ToolDraftStatus.jsx';
import { prepareAnnotatedProtein, structureResidueMapping } from '../shared/protein-context.js';
import {historicalProviderJobs,historicalStructureEvidence,validReplayCutoff} from '../shared/provider-replay.js';
import {structureCorrespondenceExport} from '../shared/structure-correspondence-export.js';
import {useToolMutationPermission} from './use-tool-mutation-permission.js';
import {useScopedFileImport} from './use-scoped-file-import.js';
import {captureStructureQuery,historicalStructureCorrespondences,selectHistoricalStructure} from '../shared/structure-observation.js';
import {archiveSupplement} from '../shared/archive-format.js';
import {validateAF3ProviderInput} from '../shared/alphafold-provider-capabilities.js';
import {useScientificDestination,useScientificDestinationContext} from './scientific-destination-context.js';
import {workspaceFieldStore} from './workspace-field-owner.js';
import AF3PartnerFields from './AF3PartnerFields.jsx';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {proteinTaskSourceSummary} from '../shared/protein-task-source.js';
import {isAF3SeedDraftValue,validAF3SeedDraft} from '../shared/af3-seed-draft.js';
import {useOwnedNumericDraft} from './use-owned-numeric-draft.js';

export default function AlphaFoldPanel({ work, readOnly, mutationsAllowed=true, onError, onCreate, proteinContext = null, structureEnabled = false, replaySnapshot = null }) {
  const destinationContext=useScientificDestinationContext();
  const mutationBlocked=readOnly||!mutationsAllowed;
  const capturePermission=useToolMutationPermission(work.id,!mutationBlocked);
  if(readOnly)proteinContext=null; // Never reinterpret old evidence with a live transcript result.
  const preparedProtein=prepareAnnotatedProtein(proteinContext);
  const replayKey=readOnly?replaySnapshot?.key||'unavailable':'live';
  const actorEpoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
  const dispatchOwner=useMemo(()=>({}),[actorEpoch,work.id,readOnly,replayKey]),committedDispatch=useRef(null);
  useInsertionEffect(()=>{committedDispatch.current=dispatchOwner;return()=>{if(committedDispatch.current===dispatchOwner)committedDispatch.current=null;};},[dispatchOwner]);
  // Field ownership also protects reads/setters, but an already captured event
  // callback needs its own dispatch capability. Never borrow a later account.
  const ownsDispatch=()=>committedDispatch.current===dispatchOwner&&workspaceFieldStore.actorAvailable()&&workspaceFieldStore.actorVersion()===actorEpoch;
  const fieldScope='alphafold'+(readOnly?`:replay:${replayKey}`:'');
  const field = (key, value) => useWorkspaceField(work.id,fieldScope,key,value);
  const [taskChoice,setTaskChoice]=field('taskChoice','existing');
  const selectedTask=['existing','similarity','predict'].includes(taskChoice)?taskChoice:'existing';
  const committedTask=useRef(null);
  useLayoutEffect(()=>{committedTask.current=selectedTask;return()=>{committedTask.current=null;};},[selectedTask,dispatchOwner]);
  useEffect(()=>{
    const task={'protein.existing':'existing','protein.similarity':'similarity','protein.predict':'predict'}[destinationContext?.id];
    if(task&&ownsDispatch()&&destinationContext.controller.pending(destinationContext.scope,destinationContext.id))setTaskChoice(task);
  },[destinationContext,dispatchOwner]);
  function chooseTask(task){
    if(!ownsDispatch())return;
    destinationContext?.controller.cancel(destinationContext.scope,destinationContext.token);
    setTaskChoice(task);
  }
  const destinations={existing:useScientificDestination('protein.existing',{ready:selectedTask==='existing'}),similarity:useScientificDestination('protein.similarity',{ready:selectedTask==='similarity'}),predict:useScientificDestination('protein.predict',{ready:selectedTask==='predict'})};
  const [accession, setAccession] = field('accession', ""), [records, setRecords] = field('records', null),
    [declarationRead, setDeclarationRead] = useState(null),
    [name, setName] = field('name', work.state.name), [type, setType] = field('type', "dna"),
    [sequence, setSequence] = field('sequence', work.state.sequence), [partners, setPartners] = field('partners', "[]"),
    [seed, setSeed] = useWorkspaceField(work.id,fieldScope,'seed',1,isAF3SeedDraftValue), [consent, setConsent] = useState(false), [busy, setBusy] = field('busy', false),
    [protein, setProtein] = field('protein', ""), [email, setEmail] = field('email', ""), [searchConsent, setSearchConsent] = useState(false);
  const [sequenceLinked, setSequenceLinked] = field('sequenceLinked', true);
  const seedContext=useMemo(()=>({}),[dispatchOwner,work.state.genome,work.state.chrom,work.state.start,work.state.sequence,work.state.reference,work.state.source,declaredSourceVersion(work.state),work.state.sequenceRevision?.id]);
  const seedDraft=useOwnedNumericDraft({value:seed,owner:dispatchOwner,context:seedContext,readOnly:mutationBlocked,onCommit:next=>{if(ownsDispatch()&&!mutationBlocked)writeWorkspaceToolUserDraft(setSeed,next);},min:0,max:2147483647,label:'Random seed',integer:true,operation:'AF3 submission and export'});
  const declarationOwner=useMemo(()=>({}),[dispatchOwner]);
  const declarationRequest=useRef(null),[declarationRetry,setDeclarationRetry]=useState(0);
  const currentDeclaration=declarationRead?.owner===declarationOwner?declarationRead:null;
  const config=!readOnly&&currentDeclaration?.status==='ready'?currentDeclaration.value:null;
  function retryDeclaration(){
    const request=declarationRequest.current;
    if(!ownsDispatch()||readOnly||request?.owner!==declarationOwner||request.status!=='failed')return;
    request.status='retired';
    setDeclarationRead({owner:declarationOwner,status:'pending'});
    setDeclarationRetry(value=>value+1);
  }
  const importSequence=useScopedFileImport({scope:JSON.stringify([work.id,replayKey]),readOnly,isOwnerCurrent:ownsDispatch,maxBytes:250000,parse:raw=>raw,onImport:raw=>{setSequenceLinked(false);writeWorkspaceToolUserDraft(setSequence,raw);},onError});
  const [accessionLinked,setAccessionLinked]=field('accessionLinked',true);
  const [selectedAlignment,setSelectedAlignment]=field('selectedAlignment',null);
  const [structureEvidence,setStructureEvidence]=field('structureEvidence',[]);
  const [structureCorrespondences,setStructureCorrespondences]=field('structureCorrespondences',work.structureCorrespondences||[]);
  useEffect(()=>{if(!readOnly&&ownsDispatch())setStructureCorrespondences(work.structureCorrespondences||[]);},[dispatchOwner,work.id,readOnly]);
  const lookupOwner=`${work.id}:${replayKey}`,lookupRequests=useRef({owner:lookupOwner,generation:0});
  // Busy is a workspace-field lease, not permission for an old task to clear
  // a newer task. Retired owners still release their own captured field.
  const runLeases=useRef(new Map());
  if(lookupRequests.current.owner!==lookupOwner)lookupRequests.current={owner:lookupOwner,generation:0};
  useLayoutEffect(()=>()=>{
    lookupRequests.current.generation++;
    for(const [owner,lease] of runLeases.current)if(lease.kind==='lookup'){
      runLeases.current.delete(owner);lease.release();
    }
  },[]);
  function beginLookup(){const owner=lookupRequests.current,generation=++owner.generation;return()=>ownsDispatch()&&lookupRequests.current===owner&&owner.generation===generation;}
  const committedLinkedAccession=useRef(null);
  useLayoutEffect(()=>{
    if(readOnly||!accessionLinked)return;
    // Retire the previous derived lookup at commit, before a late response can
    // publish during the gap preceding passive effect cleanup.
    const missing=proteinContext?.verifiedAccession!==true||!proteinContext.accession;
    const identity=JSON.stringify([lookupOwner,missing?null:proteinContext.accession]),changed=committedLinkedAccession.current!==null&&committedLinkedAccession.current!==identity;
    committedLinkedAccession.current=identity;
    if(missing||changed||lookupRequests.current.generation)lookupRequests.current.generation++;
    if(missing)writeWorkspaceToolDerivedDraft(setAccession,'');
    if(missing||changed){setRecords(null);setSelectedAlignment(null);}
  },[lookupOwner,readOnly,accessionLinked,proteinContext?.verifiedAccession,proteinContext?.accession]);
  useEffect(()=>{if(ownsDispatch()&&!lookupRequests.current.generation&&!records?.length&&structureEvidence.length)setRecords([...new Map(structureEvidence.filter(item=>item.record?.entryId&&(!accession||[item.record.uniprotAccession,item.record.accession].includes(accession))).map(item=>[item.record.entryId,item.record])).values()]);},[dispatchOwner,structureEvidence]);
  useEffect(()=>{if(!ownsDispatch()||readOnly)return;let active=true;setStructureEvidence(work.structureEvidence||[]);api(`/workspaces/${work.id}/structure-evidence`).then(result=>{if(active&&ownsDispatch()&&Array.isArray(result))setStructureEvidence(result);}).catch(error=>{if(active&&ownsDispatch())onError(error.message);});return()=>{active=false;};},[dispatchOwner,work.id,readOnly]);
  const [authorization,setAuthorization]=useState({trigger:'user'});
  const [consentContract,setConsentContract]=useState(null),[authorizationContract,setAuthorizationContract]=useState(null);
  // This is the exact caller envelope used by policy hashing, request identity
  // and admission. Native offline JSON remains buildAlphaFold3(input()).
  const af3Envelope={input:{name,type,sequence,seed:Number(seed),partners:(()=>{try{return JSON.parse(partners);}catch{return null;}})()},providerIdentity:config?.providerIdentity??null,providerContractHash:config?.providerContractHash??null};
  const declarationReason=config?.reason==null?null:typeof config.reason==='string'&&config.reason.trim().length>0&&config.reason.length<=2000?config.reason:'Backend declaration details are unavailable. Offline preparation and export remain available.';
  const providerReady=!readOnly&&config?.configured===true&&config?.submissionReady===true&&af3ManifestDisplayable(config.manifest)&&[af3Envelope.providerIdentity,af3Envelope.providerContractHash].every(value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value));
  const af3Qualification=React.useMemo(()=>{
    if(!validAF3SeedDraft(seed)||!seedDraft.valid||seedDraft.dirty)return {ready:false,reason:'Commit a whole-number seed from 0 to 2147483647 before submitting.'};
    if(!providerReady)return {ready:false,reason:null};
    try{validateAF3ProviderInput(buildAlphaFold3(af3Envelope.input),config.manifest);return {ready:true,reason:'Input fits the declared entity and capacity limits. Server admission remains authoritative.'};}
    catch(error){const reasons={'unsupported-entity':'This input contains an entity not supported by the declared backend.','chain-limit':'This input exceeds the declared chain limit.','per-chain-limit':'A chain exceeds its declared residue limit.','total-residue-limit':'This input exceeds the declared total residue limit.'};return {ready:false,reason:reasons[error?.code]||'This draft is not a valid input for the declared backend. Review the sequence, partner chains and native input requirements. Offline export remains independently available for valid native input.'};}
  },[providerReady,config?.manifest,name,type,sequence,seed,partners,seedDraft.raw,seedDraft.valid,seedDraft.dirty]);
  const contractKey=JSON.stringify([work.id,replayKey,af3Envelope.providerIdentity,af3Envelope.providerContractHash]);
  const contractOwner=React.useMemo(()=>({key:contractKey}),[contractKey,dispatchOwner]),committedContract=useRef(null);
  useLayoutEffect(()=>{committedContract.current=contractOwner;setConsent(false);setConsentContract(null);setAuthorization({trigger:'user'});setAuthorizationContract(null);return()=>{if(committedContract.current===contractOwner)committedContract.current=null;};},[contractOwner]);
  const contractConsent=providerReady&&consent&&consentContract===contractKey;
  const contractAuthorization=providerReady&&authorizationContract===contractKey?authorization:{trigger:'user'};
  const [searchAuthorization,setSearchAuthorization]=useState({trigger:'user'});
  useLayoutEffect(()=>{setSearchConsent(false);setSearchAuthorization({trigger:'user'});},[dispatchOwner]);
  const afSubmission=useSubmissionIdentity(work.id,'alphafold3'), searchSubmission=useSubmissionIdentity(work.id,'protein-similarity');
  const monitored = useWorkspaceJobs(work.id);
  const archived=work.archivedSnapshots?.sections?.results;
  const evidence=React.useMemo(()=>readOnly?historicalStructureEvidence([...(work.structureEvidence||[]),...(archiveSupplement(work.archivedSnapshots,'structureEvidence')||[])],replaySnapshot):structureEvidence,[readOnly,work.structureEvidence,work.archivedSnapshots,structureEvidence,replaySnapshot?.revision,replaySnapshot?.at]);
  const correspondences=React.useMemo(()=>readOnly?historicalStructureCorrespondences([...(work.structureCorrespondences||[]),...(archiveSupplement(work.archivedSnapshots,'structureCorrespondences')||[])],replaySnapshot):structureCorrespondences,[readOnly,work.structureCorrespondences,work.archivedSnapshots,structureCorrespondences,replaySnapshot?.revision,replaySnapshot?.at]);
  const displayedRecords=readOnly?[...new Map([...correspondences.map(item=>[item.entryId,{entryId:item.entryId}]),...evidence.filter(item=>item.record?.entryId).map(item=>[item.record.entryId,item.record])]).values()]:records;
  const currentRecords=useRef(null);
  useInsertionEffect(()=>{currentRecords.current=displayedRecords;return()=>{currentRecords.current=null;};},[displayedRecords,dispatchOwner]);
  function handoffProtein(record){
    const current=()=>ownsDispatch()&&currentRecords.current?.includes(record)===true;
    if(committedTask.current!=='existing'||!current())return;
    if(destinationContext){
      if(!destinationContext.requestOwned('protein.similarity',{isCurrent:current}))return;
    }else chooseTask('similarity');
    writeWorkspaceToolUserDraft(setProtein,record.uniprotSequence);
  }
  const jobs = readOnly?historicalProviderJobs([...(work.alphafoldJobs||[]),...(archiveSupplement(work.archivedSnapshots,'alphafoldJobs')||[]),...monitored.jobs],replaySnapshot):monitored.jobs;
  const searchJobs = readOnly?historicalProviderJobs([...(work.proteinSearchJobs||[]),...(archiveSupplement(work.archivedSnapshots,'proteinSearchJobs')||[]),...monitored.similarity],replaySnapshot):monitored.similarity;
  const [cancellingJob,setCancellingJob]=field('cancellingJob',null),[cancelMessage,setCancelMessage]=field('cancelMessage','');
  async function cancelJob(job){
    if(!ownsDispatch()||mutationBlocked||!capturePermission()()||cancellingJob)return;
    setCancellingJob(job.id);
    try{
      const result=await api(`/workspaces/${work.id}/alphafold/jobs/${job.id}/cancel`,{});
      if(!ownsDispatch())return;
      setCancelMessage(`Cancellation ${result.cancellation?.status||result.status}. Provider state: ${result.status}. Stopping refresh is a separate action.`);
      await workspaceJobs.refresh(work.id);
    }catch(error){if(ownsDispatch())onError(error.message);}
    finally{setCancellingJob(null);}
  }
  useEffect(() => {
    if (!ownsDispatch()||!sequenceLinked) return;
    if (sequenceLinked === 'dna' || !proteinContext) { writeWorkspaceToolDerivedDraft(setType,'dna'); writeWorkspaceToolDerivedDraft(setSequence,work.state.sequence); }
    else if (preparedProtein.status === 'ready') { writeWorkspaceToolDerivedDraft(setType,'protein'); writeWorkspaceToolDerivedDraft(setSequence,preparedProtein.sequence); }
    else { writeWorkspaceToolDerivedDraft(setType,'protein'); writeWorkspaceToolDerivedDraft(setSequence,''); }
  }, [dispatchOwner,sequenceLinked, type, work.state.sequence, proteinContext?.protein, proteinContext?.status,preparedProtein.sequence,preparedProtein.status]);
  const base = `/workspaces/${work.id}/alphafold`;
  useLayoutEffect(() => {
    if(!ownsDispatch()||readOnly)return;
    const request={owner:declarationOwner,status:'pending'};declarationRequest.current=request;
    setDeclarationRead({owner:declarationOwner,status:'pending'});
    const current=()=>ownsDispatch()&&declarationRequest.current===request&&request.status==='pending';
    Promise.resolve().then(()=>{if(current())return api('/alphafold/config');}).then(value=>{
      if(!current())return;request.status='ready';setDeclarationRead({owner:declarationOwner,status:'ready',value});
    }).catch(error=>{
      if(!current())return;request.status='failed';setDeclarationRead({owner:declarationOwner,status:'failed'});onError(error.message);
    });
    return()=>{request.status='retired';if(declarationRequest.current===request)declarationRequest.current=null;};
  },[declarationOwner,declarationRetry]);
  useEffect(()=>{if(!readOnly&&ownsDispatch())workspaceJobs.ensure(work.id);},[dispatchOwner,work.id,readOnly]);
  async function run(task,{allowReplay=false,mutation=false,kind='task',taskId='predict'}={}) {
    if (!ownsDispatch()||committedTask.current!==taskId||busy || runLeases.current.has(lookupOwner) || readOnly&&!allowReplay || taskId==='predict'&&!(mutation?seedDraft.canRun():seedDraft.canReadCommitted()) || mutation&&(mutationBlocked||!capturePermission()())) return;
    const owner=lookupRequests.current;
    const lease={kind,release:()=>setBusy(false)},leases=runLeases.current;
    leases.set(lookupOwner,lease);
    setBusy(true);
    try { await task(); } catch (e) { if(ownsDispatch()&&lookupRequests.current===owner&&(kind!=='lookup'||leases.get(lookupOwner)===lease))onError(e.message); }
    finally { if(leases.get(lookupOwner)===lease){leases.delete(lookupOwner);lease.release();} }
  }
  function changeAccession(value){
    if(!ownsDispatch())return;
    lookupRequests.current.generation++;
    setAccessionLinked(false);writeWorkspaceToolUserDraft(setAccession,value);setRecords(null);setSelectedAlignment(null);
    const lease=runLeases.current.get(lookupOwner);
    // Editing this field retires only a lookup, never an unrelated submission.
    if(lease?.kind==='lookup'){runLeases.current.delete(lookupOwner);lease.release();}
  }
  function input() { if(!validAF3SeedDraft(seed)||!seedDraft.canReadCommitted())throw Error('Commit a whole-number random seed before exporting or submitting.');return { name, type, sequence, seed: Number(seed), partners: JSON.parse(partners) }; }
  async function lookup(id = accession,alignment=null) {
    if(!ownsDispatch()||readOnly)return;
    const isCurrent=beginLookup();setSelectedAlignment(alignment);setAccessionLinked(false);setRecords(null);writeWorkspaceToolUserDraft(setAccession,id);
    try{const result=await api("/alphafold/database/"+encodeURIComponent(id.trim()));if(isCurrent())setRecords(result);}
    catch(error){if(isCurrent())throw error;}
  }
  useEffect(() => {
    if (!ownsDispatch()||readOnly || !accessionLinked || proteinContext?.verifiedAccession !== true || !proteinContext.accession) return;
    writeWorkspaceToolDerivedDraft(setAccession,proteinContext.accession);
    if (!structureEnabled || readOnly) return;
    let cancelled=false;const isCurrent=beginLookup();setRecords(null);setSelectedAlignment(null);
    api('/alphafold/database/'+encodeURIComponent(proteinContext.accession)).then(result=>{if(!cancelled&&isCurrent())setRecords(result);}).catch(error=>{if(!cancelled&&isCurrent())onError(error.message);});
    return()=>{cancelled=true;};
  }, [dispatchOwner,work.id,proteinContext?.accession, proteinContext?.verifiedAccession, accessionLinked, structureEnabled, readOnly]);
  const taskSource=task=>proteinTaskSourceSummary({task,historical:readOnly,accession,accessionLinked,verifiedAccession:proteinContext?.verifiedAccession===true&&proteinContext?.accession===accession,accessionProvenance:proteinContext?.accessionProvenance,mainType:type,sequenceLinked,translationStatus:preparedProtein.status,translationIdentity:{...proteinContext?.origin,source:proteinContext?.transcript?.transcriptSource?.source??proteinContext?.transcript?.source,sourceVersion:proteinContext?.transcript?.sourceVersion??proteinContext?.transcript?.transcriptSource?.sourceVersion},workingIdentity:{genome:work.state.genome,chrom:work.state.chrom,source:work.state.source,sourceVersion:declaredSourceVersion(work.state)},hasSequence:typeof protein==='string'&&protein.length>0});
  return <section className="optimization alphafold-panel">
    {!readOnly&&!mutationsAllowed&&<p role="status" aria-label="Live project permissions">Read-only shared project: use an editable copy to run or save analyses. Inspection and exports remain available.</p>}
    <div className="section-title"><div><span className="eyebrow">STRUCTURE LOOKUP & PREDICTION</span><h2>AlphaFold</h2>
      <p>Existing database proteins, similarity search, and new AlphaFold3 jobs are separate workflows. Structure predictions do not verify biological function.</p></div></div>
    <div role="group" aria-label="Protein task">{[['existing','Existing structure'],['similarity','Similarity search'],['predict','New prediction']].map(([id,label])=><button key={id} type="button" aria-pressed={selectedTask===id} onClick={()=>chooseTask(id)}>{label}</button>)}</div>
    <div aria-label="Protein input scope">{['existing','similarity','predict'].map(task=><p key={task} hidden={selectedTask!==task} data-protein-task-source={task} style={{overflowWrap:'anywhere'}}>{taskSource(task)}</p>)}</div>
    <ToolDraftStatus workspaceId={work.id} compact />
    {!readOnly&&<JobMonitoringControls workspaceId={work.id} compact />}
    {readOnly && <p role="status">Historical observations only. Live lookup, submission, policy activation and status polling are disabled. {validReplayCutoff(replaySnapshot)?`Cutoff: revision ${replaySnapshot.revision}, ${new Date(replaySnapshot.at).toISOString()}.`:'Historical cutoff unavailable.'} Equal-millisecond observations are excluded because event ordering is unavailable. {!jobs.length&&!searchJobs.length&&'No eligible stored provider snapshot; legacy or pruned history is unavailable, not reconstructed from current jobs.'} {!evidence.length&&'No structure evidence recorded before this cutoff.'}</p>}
    {!readOnly&&monitored.error && <p role="status">Job monitoring {monitored.status}: {monitored.error} <button onClick={() => workspaceJobs.refresh(work.id)}>Resume status refresh</button></p>}
    <div className="studio-grid"><div className="studio-input" hidden={selectedTask==='predict'}><section hidden={selectedTask!=='existing'} aria-label="Existing structure task">
      <h3 ref={destinations.existing.headingRef} tabIndex={-1} data-scientific-destination="protein.existing">Existing protein structures</h3>
      <label className="field-label" htmlFor="af-accession">UniProt accession</label>
      <input ref={destinations.existing.fieldRef} id="af-accession" value={accession} onChange={e => changeAccession(e.target.value)} />
      {proteinContext && <p role="status">Annotated protein context: {proteinContext.status}. {proteinContext.verifiedAccession !== true && 'No verified protein accession; a transcript or gene name is not enough for accession lookup.'}</p>}
      {proteinContext&&<p role="status">{preparedProtein.reason}</p>}
      {proteinContext?.verifiedAccession&&<p>Accession {proteinContext.accession} · {proteinContext.accessionProvenance?.source} · {proteinContext.accessionProvenance?.verification}. Context: {proteinContext.origin?.genome}/{proteinContext.origin?.chrom}, transcript {proteinContext.origin?.transcriptId}.</p>}
      <button disabled={busy||readOnly} onClick={() => run(() => lookup(),{kind:'lookup',taskId:'existing'})}>Look up AlphaFold database</button>
      <p>Lookup fetches existing protein predictions—not predictions of your edited DNA. Results may have multiple fragments.</p>
      {displayedRecords && (displayedRecords.length ? displayedRecords.map((record, i) => <article key={(record.entryId || record.modelEntityId || i) + "-" + i}>
        <h4>{record.uniprotDescription || record.entryId || record.modelEntityId || accession}</h4>
        <p>{record.organismScientificName} · residues {record.uniprotStart ?? "?"}–{record.uniprotEnd ?? "?"} · version {record.latestVersion ?? "?"}</p>
        <p>{record.toolUsed || "Prediction method not supplied"} · {record.entryId || record.modelEntityId} · reported global confidence {record.globalMetricValue ?? "not supplied"}</p>
{readOnly?<HistoricalStructure {...selectHistoricalStructure(record.entryId,evidence,correspondences)}/>:<StructureMapping record={record} context={proteinContext} alignment={selectedAlignment} readOnly={readOnly} mutationsAllowed={mutationsAllowed} onError={onError} work={work} workspaceId={work.id} savedEvidence={evidence.filter(item=>item.record?.entryId===record.entryId).at(-1)} onCorrespondence={item=>setStructureCorrespondences(previous=>[...previous.filter(record=>record.id!==item.id),item])} onEvidence={item=>setStructureEvidence(previous=>[...previous.filter(record=>record.id!==item.id),item])}/>}
        {[['mmCIF', record.cifUrl], ['PDB', record.pdbUrl], ['Confidence JSON', record.paeDocUrl]].map(([label, url]) => safeStructureUrl(url) && <a key={label} href={safeStructureUrl(url)} target="_blank" rel="noreferrer">{label} ↗ </a>)}
        {record.uniprotSequence && <button onClick={() => handoffProtein(record)}>Use protein for similarity search</button>}
      </article>) : <p>{readOnly?'No eligible historical structure observation.':'No database prediction found for this accession.'}</p>)}
      {!readOnly&&<SavedStructureEvidence evidence={evidence} correspondences={correspondences}/>}
      </section><section hidden={selectedTask!=='similarity'} aria-label="Similarity search task">
      <h3 ref={destinations.similarity.headingRef} tabIndex={-1} data-scientific-destination="protein.similarity">Protein similarity search</h3>
      <p>BLASTP against UniProtKB/Swiss-Prot. A similar protein is not necessarily an identical structure or function, and may not have an AlphaFold entry.</p>
      <label className="field-label" htmlFor="af-protein">Protein sequence / single-record FASTA</label>
      <textarea ref={destinations.similarity.fieldRef} id="af-protein" className="json-editor" value={protein} onChange={e => writeWorkspaceToolUserDraft(setProtein,e.target.value)} />
      <label className="field-label" htmlFor="af-email">Email required by EMBL-EBI</label>
      <input id="af-email" type="email" value={email} onChange={e => writeWorkspaceToolUserDraft(setEmail,e.target.value)} />
      <label><input type="checkbox" checked={searchConsent} onChange={e => {if(ownsDispatch())setSearchConsent(e.target.checked);}} /> Send this protein sequence and email to EMBL-EBI for BLAST.</label>
      {!readOnly&&<ComputationPolicyControls workspaceId={work.id} action="protein-similarity" provider="embl-ebi-blastp" input={{sequence:protein,email}} mutationsAllowed={mutationsAllowed} consentGranted={searchConsent} onAuthorization={value=>{if(ownsDispatch())setSearchAuthorization(value);}} onError={onError}/>}
      <button disabled={busy || mutationBlocked || (!searchConsent && !searchAuthorization.policyId)} onClick={() => run(async () => {
        const payload={sequence:protein,email};
        try { await api(base + "/similarity", {...payload,consent:searchConsent||Boolean(searchAuthorization.policyId),computation:searchSubmission.begin(payload,searchAuthorization)}); if(ownsDispatch())searchSubmission.acknowledged(); }
        catch(error){if(ownsDispatch())searchSubmission.rejected(error);throw error;}
        finally { if(ownsDispatch())await workspaceJobs.refresh(work.id); }
      },{mutation:true,taskId:'similarity'})}>Find similar proteins</button>
      {searchJobs.map(job => <article key={job.id}><strong>BLAST: {job.status}</strong>
        {typeof job.sequence==='string'&&<button onClick={()=>download('blast-'+job.id+'-query.json',JSON.stringify({jobId:job.id,sequence:job.sequence,database:job.database,provider:job.provider,inputHash:job.inputHash,historicalObservation:job.historicalObservation,limitations:'Stored query only. Contact email and unspecified request fields are not reconstructed.'},null,2))}>Export stored search query</button>}
        {readOnly&&<HistoricalJobNotice job={job}/>}
        {job.error && <p>{job.error}</p>}
        {job.noHits && <p>No significant hits reported by BLAST.</p>}
        {job.parsingWarning && <p>{job.parsingWarning}</p>}
        {(job.hits || []).map((hit, i) => <div key={hit.accession || i}>
          <button disabled={busy||readOnly} onClick={() => run(() => lookup(hit.accession),{kind:'lookup',taskId:'similarity'})}>Look up {hit.accession} in AlphaFold DB</button>
          {(hit.alignments||[]).map(hsp=><button key={hsp.id} disabled={busy||readOnly||hsp.status!=='parsed'} onClick={()=>run(()=>lookup(hit.accession,{jobId:job.id,querySequence:job.sequence,accession:hit.accession,hsp}),{kind:'lookup',taskId:'similarity'})}>Map explicit alignment {hsp.id+1} to {hit.accession}{hsp.status!=='parsed'?' · incomplete':''}</button>)}
          {hit.alignmentsTruncated&&<small>First 100 HSPs retained for this hit; additional alignments are not mapped.</small>}
          <p>{hit.identityPercent != null ? `${hit.identityPercent}% identity` : "Identity unavailable"} · alignment {hit.alignmentLength ?? "?"} aa · E-value {hit.evalue ?? "?"}. First alignment segment, not whole-query identity.</p>
        </div>)}
        {job.result && <button onClick={() => download("blast-" + job.id + ".txt", job.result, "text/plain")}>Download BLAST report</button>}
        {job.resultTruncated && <p>Stored report truncated to 100,000 characters.</p>}
      </article>)}
    </section></div><div className="studio-output" hidden={selectedTask!=='predict'}>
      <h3 ref={destinations.predict.headingRef} tabIndex={-1} data-scientific-destination="protein.predict">New AlphaFold3 input</h3>
      <label className="field-label" htmlFor="af-name">Job name</label><input id="af-name" value={name} onChange={e => writeWorkspaceToolUserDraft(setName,e.target.value)} />
      <label className="field-label" htmlFor="af-type">Main chain type</label>
      <select id="af-type" value={type} onChange={e => {importSequence.invalidate();setSequenceLinked(false);writeWorkspaceToolUserDraft(setType,e.target.value);}}><option value="dna">DNA</option><option value="protein">Protein</option><option value="rna">RNA</option></select>
      <label className="field-label" htmlFor="af-sequence">Sequence / single-record FASTA</label>
      <textarea ref={destinations.predict.fieldRef} id="af-sequence" className="json-editor" value={sequence} onChange={e => { importSequence.invalidate();setSequenceLinked(false); writeWorkspaceToolUserDraft(setSequence,e.target.value); }} />
      <p role="status">Sequence: {sequenceLinked ? (type === 'dna' ? 'linked to current working DNA' : sequence ? 'linked to annotated translated protein; not an inferred reference structure identity' : 'annotated protein unavailable or incomplete; choose a valid interpretation') : 'user-supplied; retained when browsing or editing'}.</p>
      <div className="button-row"><button onClick={() => { importSequence.invalidate();writeWorkspaceToolUserDraft(setType,"dna"); setSequenceLinked('dna'); writeWorkspaceToolUserDraft(setSequence,work.state.sequence); }}>Use current edited DNA</button>
        <label>Upload FASTA / text <input type="file" disabled={readOnly} accept=".fa,.fasta,.fna,.faa,.txt" onChange={importSequence} /></label></div>
      <AF3PartnerFields workspaceId={work.id} panelScope={fieldScope} value={partners} owner={dispatchOwner} editable={true}
        sourceContext={{genome:work.state.genome,chrom:work.state.chrom,start:work.state.start,workingSequence:work.state.sequence,source:work.state.source,sourceVersion:declaredSourceVersion(work.state),sequenceRevision:work.state.sequenceRevision?.id??null,replayKey,mainType:type}}
        onChange={text=>{if(ownsDispatch())writeWorkspaceToolUserDraft(setPartners,text);}}/>
      <label className="field-label" htmlFor="af-partners">Partner chains (JSON array: type, sequence, optional id)</label>
      <textarea id="af-partners" value={partners} onChange={e => {if(ownsDispatch())writeWorkspaceToolUserDraft(setPartners,e.target.value);}} placeholder={'[{"type":"protein","id":"B","sequence":"MPEPTIDE"}]'} />
      <label className="field-label" htmlFor="af-seed">Random seed</label><input id="af-seed" type="text" inputMode="numeric" readOnly={mutationBlocked} value={seedDraft.raw} aria-invalid={!seedDraft.valid} aria-describedby="af-seed-guidance" onChange={seedDraft.onChange} onKeyDown={seedDraft.onKeyDown}/><small id="af-seed-guidance" role={seedDraft.error?'alert':'status'}>{seedDraft.error||seedDraft.guidance||'Committed whole-number seed. Enter commits changes; Escape restores the last committed seed.'}</small>
      <button disabled={busy||!seedDraft.valid||seedDraft.dirty} onClick={() => run(() => { const data = buildAlphaFold3(input()); download("alphafold3-input.json", JSON.stringify(data, null, 2)); },{allowReplay:true})}>Export AlphaFold3 JSON</button>
      <button disabled={busy || readOnly || type !== "dna" || !seedDraft.valid || seedDraft.dirty} onClick={() => run(() => { const data = buildAlphaFold3(input()); onCreate(data.sequences[0].dna.sequence, name); })}>Open DNA in sequence editor</button>
      <p>Exports native alphafold3 dialect v1 (not the AlphaFold Server website format). DNA allows only A/C/G/T; ambiguous bases are rejected. No automatic translation or double-strand partner is assumed. Large inputs may exceed GPU capacity.</p>
      <h3>Connected AF3 backend</h3>
      <section aria-label="AF3 provider declaration">
        <p role="status" aria-label="AF3 new submission readiness">{readOnly?'Backend configuration is not retrieved in historical replay.':currentDeclaration?.status==='failed'?'Backend declaration read failed; new submissions are unavailable. Offline input preparation and export remain available.':!config?'Checking backend declaration. Offline input preparation and export remain available.':providerReady?'Backend configured; declared contract ready for a new submission. Server admission still validates this input.':config.configured?'Backend configured; new submissions are not ready.':'No backend configured; new submissions are unavailable.'}</p>
        {!readOnly&&currentDeclaration?.status==='failed'&&<button type="button" onClick={retryDeclaration}>Retry backend declaration</button>}
        {!readOnly&&<><p>Offline AlphaFold3 JSON export and original-job inspection remain available independently of new-submission readiness.</p>{config&&<p>Declaration status: {['missing','invalid','unverified','ready'].includes(config.capabilityStatus)?config.capabilityStatus:'unavailable'}.</p>}{declarationReason&&<p>{declarationReason}</p>}{config?.manifest?<AF3ManifestDetails manifest={config.manifest}/>:<p>Provider, model version, entity limits and access declaration are unavailable; no capabilities are inferred from the endpoint.</p>}</>}
      </section>
      {providerReady&&<p role="status" aria-label="AF3 input qualification">{af3Qualification.reason}</p>}
      <label><input id="af3-transmission-consent" type="checkbox" disabled={!providerReady||mutationBlocked} checked={contractConsent} onChange={e => {if(!ownsDispatch()||committedContract.current!==contractOwner)return;setConsent(e.target.checked);setConsentContract(contractKey);}} /> I agree to send these sequences to this declared AF3 backend and accept its compute costs.</label>
      {!readOnly&&<ComputationPolicyControls key={contractKey} workspaceId={work.id} action="alphafold3" provider="configured-af3" input={af3Envelope} mutationsAllowed={mutationsAllowed&&seedDraft.valid&&!seedDraft.dirty} isInputCurrent={seedDraft.canRun} consentGranted={contractConsent&&af3Qualification.ready} onAuthorization={value=>{if(!ownsDispatch()||committedContract.current!==contractOwner)return;setAuthorization(value);setAuthorizationContract(contractKey);}} onError={onError} />}
      <button disabled={busy || mutationBlocked || !providerReady || !af3Qualification.ready || (!contractConsent && !contractAuthorization.policyId)} onClick={() => run(async () => {
        if(!ownsDispatch()||committedContract.current!==contractOwner||!providerReady||!af3Qualification.ready||(!contractConsent&&!contractAuthorization.policyId))return;
        validateAF3ProviderInput(buildAlphaFold3(af3Envelope.input),config.manifest);
        try { await api(base + "/jobs", { ...af3Envelope, consent:contractConsent||Boolean(contractAuthorization.policyId), computation:afSubmission.begin(af3Envelope,contractAuthorization) }); if(ownsDispatch()){afSubmission.acknowledged();setConsent(false);} }
        catch(error){if(ownsDispatch())afSubmission.rejected(error);throw error;}
        finally { if(ownsDispatch())await workspaceJobs.refresh(work.id); }
      },{mutation:true})}>Submit AlphaFold3 job</button>
      <p>Protein-search cancellation is not supported by this BLAST adapter. Stop refreshing only pauses local status checks; it does not stop EMBL-EBI computation.</p>
      {!readOnly&&!config?.cancellationSupported&&<p>The current AlphaFold3 declaration does not enable cancellation for new-contract jobs. Original jobs use their recorded contract or legacy adapter capability; manage unsupported jobs at the original provider.</p>}
      {cancelMessage&&<p role="status">{cancelMessage}</p>}
      {jobs.map(job => <article key={job.id} data-af3-job-id={job.id}><strong>{job.input?.name || "AF3 job"}: {job.status}</strong>
        <section aria-label="Recorded AF3 provider declaration">{af3RecordedContractDisplayable(job.providerContract)?<><AF3ManifestDetails manifest={job.providerContract.manifest}/><p>Contract captured by BioLens: {job.providerContract.declaredAt}. Contract hash: {job.providerContract.providerContractHash}. Provider identity: {job.providerContract.providerIdentity}.</p></>:<p>{job.providerContract!=null?'Recorded provider/model metadata is incomplete or unavailable; export preserves it as recorded.':"Provider/model metadata was not recorded for this job. Today's declaration is not substituted."}</p>}</section>
        {job.input&&<button onClick={()=>download('af3-'+job.id+'-input.json',JSON.stringify({jobId:job.id,input:job.input,inputHash:job.inputHash,historicalObservation:job.historicalObservation,providerContract:job.providerContract??null,providerMetadataStatus:job.providerContract?.manifest?'recorded':'unrecorded'},null,2))}>Export stored job input</button>}
        {readOnly&&<HistoricalJobNotice job={job}/>}
        {!['completed','failed','cancelled'].includes(job.status)&&<button disabled={mutationBlocked||!!cancellingJob||!(job.providerContract?job.providerContract.manifest?.cancellation?.supported&&config?.cancellationSupported:config?.legacyCancellationSupported)||['requested','unknown'].includes(job.cancellation?.status)} onClick={()=>cancelJob(job)}>Request cancellation of {job.input?.name||job.id}</button>}
        {job.cancellation&&<p>Cancellation {job.cancellation.status}; confirmed cancellation is separate from a request. {job.cancellation.error}</p>}
        {job.error && <p>{job.error}</p>}
        {job.results != null && <><pre className="sequence-result">{JSON.stringify(job.results, null, 2)}</pre><button onClick={() => download("af3-results-" + job.id + ".json", JSON.stringify(job.results, null, 2))}>Download job results</button></>}
      </article>)}
    </div></div>
  </section>;
}
export function AF3ManifestDetails({manifest}){
  if(!af3ManifestDisplayable(manifest))return <p>Recorded or configured provider declaration is incomplete or unavailable. No provider/model capabilities are inferred; export preserves the stored metadata as recorded.</p>;
  return <div><p>Operator-declared provider: {manifest.provider.name} ({manifest.provider.id}). Model: {manifest.model.name}. Model version: {manifest.modelVersionStatus==='declared'?manifest.model.version:'Unknown — operator did not declare a model version'}.</p><p>Adapter: {manifest.adapterVersion}. Input: {manifest.input.dialect}, versions {manifest.input.versions.join(', ')}. Supported entities: {manifest.entities.join(', ')}.</p><p>Declared limits: {manifest.limits.maxChains} chains; {manifest.limits.maxTotalResidues} total residues. Per chain: {manifest.entities.map(entity=>`${entity} ${manifest.limits.maxResiduesPerChain[entity]}`).join('; ')}.</p><p>Access/license declaration: {manifest.declaration.accessAndLicense==='operator-confirmed'?'Operator-confirmed':'Unverified'}. Declaration source: {manifest.declaration.source}. Operator reviewed: {manifest.declaration.reviewedAt}. These are operator declarations, not independent verification of the model, access rights or available compute.</p></div>;
}
// Presentation validation only: imported/historical JSON is not trusted UI
// structure. Passing this check grants no submission or scientific authority.
export function af3ManifestDisplayable(value){
  const object=item=>item!==null&&typeof item==='object'&&!Array.isArray(item),string=(item,max)=>typeof item==='string'&&item.length>0&&item.length<=max,integer=(item,max)=>Number.isSafeInteger(item)&&item>=1&&item<=max;
  if(!object(value)||!object(value.provider)||!object(value.model)||!object(value.input)||!object(value.limits)||!object(value.limits.maxResiduesPerChain)||!object(value.declaration))return false;
  if(value.schema!=='biolens-af3-provider-capabilities/1'||value.adapterVersion!=='biolens-af3-http-jobs/1')return false;
  if(!string(value.provider.name,200)||!string(value.provider.id,128)||!string(value.model.name,200)||!string(value.adapterVersion,128))return false;
  if(!(value.modelVersionStatus==='unknown'&&value.model.version===null||value.modelVersionStatus==='declared'&&string(value.model.version,200)))return false;
  if(value.input.dialect!=='alphafold3'||!Array.isArray(value.input.versions)||value.input.versions.length!==1||value.input.versions[0]!==1)return false;
  if(!Array.isArray(value.entities)||value.entities.length<1||value.entities.length>3||new Set(value.entities).size!==value.entities.length||value.entities.some(entity=>!['protein','dna','rna'].includes(entity)))return false;
  if(!integer(value.limits.maxChains,26)||!integer(value.limits.maxTotalResidues,100000)||value.entities.some(entity=>!integer(value.limits.maxResiduesPerChain[entity],value.limits.maxTotalResidues)))return false;
  const declaration=value.declaration;
  if(!['operator-confirmed','unverified'].includes(declaration.accessAndLicense)||!string(declaration.source,2000)||typeof declaration.reviewedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(declaration.reviewedAt))return false;
  const timestamp=Date.parse(declaration.reviewedAt);return Number.isFinite(timestamp)&&new Date(timestamp).toISOString()===declaration.reviewedAt;
}
export function af3RecordedContractDisplayable(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||value.schema!=='biolens-af3-provider-contract/1'||!af3ManifestDisplayable(value.manifest))return false;
  if(!['providerIdentity','capabilityHash','providerContractHash'].every(key=>typeof value[key]==='string'&&/^[a-f0-9]{64}$/.test(value[key])))return false;
  return typeof value.declaredAt==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.declaredAt)&&Number.isFinite(Date.parse(value.declaredAt))&&new Date(value.declaredAt).toISOString()===value.declaredAt;
}
function HistoricalJobNotice({job}){return <p role="status">Stored observation at {new Date(job.historicalObservation.observedAt).toISOString()}, workspace revision {job.historicalObservation.workspaceRevision}. This is the last recorded observation before the cutoff, not an inferred provider transition. {job.historicalObservation.omittedSnapshots>0&&`${job.historicalObservation.omittedSnapshots} intermediate snapshots omitted by retention bounds.`} {job.inputUnavailable} {job.outputUnavailable?.reason} {job.observationUnavailable?.reason} {job.pollError}</p>;}
export function SavedStructureEvidence({evidence,correspondences}){
  const [limit,setLimit]=useState(20);
  const entryIds=[...new Set([...evidence.map(item=>item.record?.entryId),...correspondences.map(item=>item.entryId)].filter(id=>typeof id==='string'&&id.length))];
  if(!entryIds.length)return null;
  return <details aria-label="Saved structure evidence"><summary>Saved structure evidence ({entryIds.length})</summary><p>Recorded snapshots, not the current protein context. Stored correspondence is shown as recorded; opening this view does not look up a protein or reinterpret its residues.</p>{entryIds.slice(0,limit).map(entryId=><article key={entryId}><h4>{entryId}</h4><HistoricalStructure {...selectHistoricalStructure(entryId,evidence,correspondences)}/></article>)}{entryIds.length>limit&&<button onClick={()=>setLimit(value=>value+20)}>Show 20 more saved structures ({entryIds.length-limit} remaining)</button>}</details>;
}
function HistoricalStructure({evidence,correspondence}){return <div><p>Stored structure evidence recorded {evidence.recordedAt}, original revision {evidence.origin?.revision}. {evidence.content}. {correspondence?'Stored residue correspondence is shown verbatim, not recomputed against current DNA.':'Stored residue correspondence is unavailable; it is not recomputed in this recorded view.'} {evidence.omissionReason}</p>{correspondence&&<section aria-label="Stored structure correspondence"><p>Original query revision {correspondence.queryOrigin.revision}; applicability {correspondence.mapping.status}. {correspondence.mapping.reason}</p><p>{correspondence.validationScope?.transcript} {correspondence.validationScope?.referenceFlanks}</p><p>{correspondence.mapping.mapped.length} mapped residues; unavailable ranges: {correspondence.mapping.unavailable.map(range=>`${range.start}–${range.end}: ${range.reason}`).join('; ')||'none reported'}.</p><button onClick={()=>download(`${evidence.record.entryId}-historical-correspondence.json`,JSON.stringify(correspondence,null,2),'application/json')}>Export stored structure correspondence</button></section>}<button onClick={()=>download(`${evidence.record.entryId}-historical-evidence.json`,JSON.stringify(evidence,null,2),'application/json')}>Export stored structure evidence</button></div>;}

function StructureMapping({record,context,alignment,readOnly,mutationsAllowed=true,onError,work,workspaceId,savedEvidence,onEvidence,onCorrespondence}) {
  const [coordinateMap,setCoordinateMap]=useState(null),[loading,setLoading]=useState(false),epoch=useRef(0);
  const [observationStatus,setObservationStatus]=useState('');
  const capturePermission=useToolMutationPermission(workspaceId,!readOnly&&mutationsAllowed);
  useEffect(()=>{epoch.current++;setCoordinateMap(null);setLoading(false);return()=>{epoch.current++;};},[workspaceId,record,readOnly]);
  async function retrieve(){
    if(readOnly||loading)return;const permission=capturePermission(),request=++epoch.current;let query=null;
    if(mutationsAllowed&&permission()){try{query=captureStructureQuery(work,context,alignment);}catch(error){setObservationStatus('Correspondence not recorded: '+error.message);}}
    setLoading(true);
    try{const accession=record.uniprotAccession||record.accession;
      const saveAllowed=mutationsAllowed&&permission(),result=saveAllowed?await api(`/workspaces/${workspaceId}/structure-evidence`,{accession,entryId:record.entryId}):await api('/alphafold/database/'+encodeURIComponent(accession)+'/structure?'+new URLSearchParams({entryId:record.entryId}));
      if(epoch.current===request){setCoordinateMap(result.coordinateMap);if(mutationsAllowed&&result.evidence)onEvidence(result.evidence);}
      if(query&&result.evidence&&permission()){
        const observation=await api(`/workspaces/${workspaceId}/structure-correspondences`,{query,evidenceId:result.evidence.id,coordinateMapHash:result.evidence.coordinateMapHash});
        if(epoch.current===request){onCorrespondence?.(observation);setObservationStatus('Original query correspondence recorded for replay. Transcript annotations and external reference flanks remain declared context, not independently verified biological evidence.');}
      }}
    catch(error){if(epoch.current===request)onError(error.message);}finally{if(epoch.current===request)setLoading(false);}
  }
  const availableMap=coordinateMap||savedEvidence?.coordinateMap||record.coordinateMap;
  const mapping=structureResidueMapping({...record,coordinateMap:availableMap},context,{alignment});
  const inventoryOwner=useMemo(()=>({}),[workspaceId,record,context,alignment,availableMap]),committedInventory=useRef(null);
  const [inventoryPage,setInventoryPage]=useState({owner:null,index:0});
  useLayoutEffect(()=>{committedInventory.current=inventoryOwner;return()=>{if(committedInventory.current===inventoryOwner)committedInventory.current=null;};},[inventoryOwner]);
  const pageCount=Math.max(1,Math.ceil(mapping.mapped.length/100)),page=inventoryPage.owner===inventoryOwner?Math.min(inventoryPage.index,pageCount-1):0;
  const visibleMappings=mapping.mapped.slice(page*100,(page+1)*100),remaining=mapping.mapped.length-visibleMappings.length;
  const changePage=index=>{if(committedInventory.current!==inventoryOwner||!Number.isSafeInteger(index)||index<0||index>=pageCount)return;setInventoryPage({owner:inventoryOwner,index});};
  return <div className="structure-residue-mapping"><p>Applicability: {mapping.status}. {mapping.reason}</p>
    {observationStatus&&<p role="status">{observationStatus}</p>}
    {!mutationsAllowed&&<small>Live read-only inspection: coordinates can be retrieved and exported, but no evidence is saved to this project.</small>}
    <button disabled={readOnly||loading||!record.entryId||!(record.uniprotAccession||record.accession)} onClick={retrieve}>{loading?'Retrieving coordinates…':'Check actual structure coordinates'}</button>
    <p>Coordinate availability: {mapping.coordinates.status}. {mapping.coordinates.reason}</p>
    {mapping.coordinates.chains.length>0&&<p>{mapping.coordinates.chains.map(chain=>`Chain ${chain.labelAsymId} (author ${(chain.authAsymIds||[]).join(', ')||'unknown'}): ${chain.status} · ${chain.basis}`).join('; ')}</p>}
    {savedEvidence&&<p>Recorded evidence: {savedEvidence.content}. Original workspace revision {savedEvidence.origin.revision}, sequence hash {savedEvidence.origin.sequenceHash}. {savedEvidence.omissionReason} Current correspondence is revalidated, not inferred from the saved revision.</p>}
    {availableMap&&<><button onClick={()=>download(`${record.entryId}-coordinates.json`,JSON.stringify(structureCorrespondenceExport({record,coordinateMap:availableMap,mapping,evidence:savedEvidence,context,workspaceId}),null,2),'application/json')}>Export coordinates and correspondence</button><p>SHA-256 {availableMap.provenance?.sha256} · retrieved {availableMap.provenance?.fetchedAt}. Predicted model coordinates, not measured conformation. Export retains models, alternate locations and occupancies.</p></>}
    {mapping.mapped.length>0&&<section aria-label="Residue inventory paging"><p>Showing mappings {page*100+1}–{page*100+visibleMappings.length} of {mapping.mapped.length} · {remaining} not shown on this page. This page applies to both residue lists when available; original query indexes are retained.</p><button type="button" aria-label="Previous residue mappings" disabled={page===0} onClick={()=>changePage(page-1)}>Previous residue mappings</button><span> Page {page+1} of {pageCount} </span><button type="button" aria-label="Next residue mappings" disabled={page>=pageCount-1} onClick={()=>changePage(page+1)}>Next residue mappings</button></section>}
    {mapping.coordinates.status==='sequence-validated'&&<details><summary>Coordinate presence by query residue</summary><p>Missing coordinates remain distinct from unavailable sequence correspondence. All mapped positions are included in the export.</p><ul>{visibleMappings.map(residue=><li key={residue.index}>Query {residue.index}: {residue.coordinates?.status||'unresolved'} · {(residue.coordinates?.chains||[]).map(chain=>`chain ${chain.labelAsymId}, label ${chain.labelSeqId}, author ${chain.authSeqId??'?'}${chain.insertionCode||''}, ${chain.status}, models [${chain.models.map(model=>model??'unspecified').join(', ')}], altlocs [${chain.alternateLocations.map(alt=>alt??'default').join(', ')}]`).join('; ')}</li>)}</ul></details>}
    {mapping.coverage&&<><p>Reported target-protein fragment: residues {mapping.coverage.start}–{mapping.coverage.end} (one-based inclusive). {mapping.mapped.length} query residues have CDS base mappings. Metadata bounds do not verify chain coordinate availability or internal missing residues.</p>
      {mapping.provenance&&<p>Alignment job {mapping.provenance.jobId} · HSP {mapping.provenance.hspId+1} · {mapping.provenance.source} · {mapping.provenance.version}. Confidence scores do not establish applicability or function.</p>}
      {mapping.unavailable.length>0&&<p>Unavailable ranges: {mapping.unavailable.map(range=>`${range.start}–${range.end}: ${range.reason}`).join('; ')}.</p>}
      <details><summary>Residue-to-genome correspondence</summary><p>Base coordinates are zero-based. Inserted bases have no source coordinate; reference-derived flanks have no working coordinate.</p><ol start={page*100+1}>{visibleMappings.map(residue=><li key={residue.index}>Residue {residue.index} {residue.aminoAcid}{residue.targetIndex?' → target '+residue.targetIndex+' '+residue.targetAminoAcid+(residue.identical?' (identical)':' (mismatch)'):''} ({residue.codon}) · working [{residue.bases.map(base=>base.working??'reference').join(', ')}] · source [{residue.bases.map(base=>base.source??'inserted').join(', ')}]</li>)}</ol></details>
      {mapping.stopCodon&&<small>The terminal stop codon remains in CDS mapping and is not a protein residue.</small>}
    </>}
  </div>;
}
