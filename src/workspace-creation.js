import {api} from './api.js';
import {applyAction,initialState} from '../shared/model.js';
import {verifyProjectArchive} from '../shared/project-archive.js';

export function createWorkspaceCreation({work,user,historyIndex,newName,readNewSequencePreview,documentSubmissionRef,statusIdentity,workRef,loadGeneration,navigationPreviewRef,viewTimer,gestureSamples,isCurrentModalSession,captureModalSession,finishNavigation,setDocumentSubmission,setNotice,setModal,fetchWorkspaceList,accept,setHistoryIndex,setPlaying,setActiveAnalysis,activatePanel,fail,savedRegionOriginal,publicationOwner,readSavedWorkspace,reloadImportedWorkspace}){
  function beginDocumentSubmission(label){
    const previous=documentSubmissionRef.current;
    if(previous&&previous.actor===statusIdentity.current?.userId&&previous.workspaceId===workRef.current?.id&&previous.generation===loadGeneration.current&&isCurrentModalSession(previous.session)){
      setNotice(`${previous.label} is already in progress. Closing this panel does not cancel saved records.`);return null;
    }
    // Claim before captureDocumentIntent consumes the canonical modal token.
    const claim={label,actor:statusIdentity.current?.userId,workspaceId:workRef.current?.id,generation:loadGeneration.current,session:captureModalSession()};
    documentSubmissionRef.current=claim;setDocumentSubmission(claim);
    try{const intent=captureDocumentIntent();Object.assign(claim,intent);intent.submission=claim;return intent;}
    catch(error){releaseDocumentSubmission({submission:claim});throw error;}
  }
  function releaseDocumentSubmission(intent){
    intent?.createdWorkspaces?.clear();
    if(intent?.birthReadScope)publicationOwner?.discardReads(intent.birthReadScope);
    if(intent?.submission&&documentSubmissionRef.current===intent.submission){documentSubmissionRef.current=null;setDocumentSubmission(null);}
    const refresh=intent?.refreshAfterRelease;
    if(refresh&&typeof readSavedWorkspace==='function'){
      intent.refreshAfterRelease=null;
      const current=()=>documentActorCurrent(intent)&&workRef.current===refresh.workspace&&loadGeneration.current===refresh.generation;
      // End the old native ACK borrow before asking the original saved reader
      // for a newer membership/scientific head. Its original deadline remains.
      if(current())void readSavedWorkspace({workspaceId:refresh.workspace.id,userId:intent.actor,generation:refresh.generation,isCurrent:current,reason:'import-membership-refresh',apply:fresh=>accept(fresh,{readOnlyRefresh:true,preservePresentation:true})});
    }
  }
  function documentInputIntent(){
    const claim=documentSubmissionRef.current,owned=claim&&claim.actor===statusIdentity.current?.userId&&claim.workspaceId===workRef.current?.id&&claim.generation===loadGeneration.current&&isCurrentModalSession(claim.session);
    setModal(value=>value);
    // Keep the current surface blocked, but do not rebase the captured workflow:
    // older success must not close/clear/focus newer controlled input.
    if(owned){claim.session=captureModalSession();setDocumentSubmission({...claim});}
    return captureModalSession();
  }
  function captureDocumentIntent(){
    const current=workRef.current,actor=user?.id;
    if(!current||current.id!==work.id||!actor||statusIdentity.current?.userId!==actor)throw new Error('The account or workspace changed. Review this document action again.');
    const preview=navigationPreviewRef.current;
    if(preview?.workspaceId===current.id&&preview.generation===loadGeneration.current)finishNavigation(preview.generation,true);
    ++loadGeneration.current;
    clearTimeout(viewTimer.current);gestureSamples.current=[];
    setModal(value=>value);
    return {actor,workspaceId:current.id,generation:loadGeneration.current,session:captureModalSession(),...(publicationOwner?{fundingCurrent:publicationOwner.captureDocumentFunding()}:{})};
  }
  function documentActorCurrent(intent){return statusIdentity.current?.userId===intent.actor&&intent.fundingCurrent?.()!==false;}
  function documentIntentCurrent(intent){return documentActorCurrent(intent)&&workRef.current?.id===intent.workspaceId&&loadGeneration.current===intent.generation&&isCurrentModalSession(intent.session);}
  async function documentRequest(intent,url,payload){
    // Issued writes remain durable. Never dispatch the next phase under a new
    // browser account merely because an old creation workflow is still running.
    if(!documentActorCurrent(intent))return null;
    let result;
    if(publicationOwner&&url===`/workspaces/${intent.workspaceId}/import-tracks`){
      intent.birthReadScope??=()=>documentActorCurrent(intent);
      result=await publicationOwner.readDocumentTrackImport(workRef.current,payload,{isCurrent:intent.birthReadScope});
    }else if(publicationOwner&&url==='/workspaces/import'){
      intent.birthReadScope??=()=>documentActorCurrent(intent);
      result=await publicationOwner.readDocumentImport(payload,{isCurrent:intent.birthReadScope,canPublish:()=>documentIntentCurrent(intent),reloadHandoff:typeof reloadImportedWorkspace==='function'});
    }else if(publicationOwner&&url===`/workspaces/${intent.workspaceId}/copy`){
      intent.birthReadScope??=()=>documentActorCurrent(intent);
      result=await publicationOwner.readDocumentCopy(workRef.current,payload,{isCurrent:intent.birthReadScope,canPublish:()=>documentIntentCurrent(intent)});
    }else if(url==='/workspaces'&&publicationOwner){
      intent.birthReadScope??=()=>documentActorCurrent(intent);
      result=await publicationOwner.readDocumentBirth(payload,{isCurrent:intent.birthReadScope,canPublish:()=>documentIntentCurrent(intent)});
    }else if(publicationOwner&&intent.createdWorkspaces?.has(url.split('/')[2])&&url.endsWith('/events')){
      result=await publicationOwner.readDocumentAction(intent.createdWorkspaces.get(url.split('/')[2]),payload,{isCurrent:intent.birthReadScope});
      intent.createdWorkspaces.set(result.workspace.id,result.workspace);
    }else result=await api(url,payload);
    return documentActorCurrent(intent)?result:null;
  }
  async function refreshDocumentList(intent){
    return fetchWorkspaceList(intent.actor);
  }
  async function prepareCreatedDocument(intent,{name,load,view,analysis}){
    let prepared=await documentRequest(intent,'/workspaces',{name});
    if(!prepared)return null;
    const createdId=prepared.id;
    if(publicationOwner){intent.createdWorkspaces??=new Map();intent.createdWorkspaces.set(createdId,prepared);}
    if(typeof createdId!=='string')throw new Error('The created workspace has no valid identity.');
    for(const [type,payload] of [['load',load],['view',view],['analysis',analysis]]){
      if(!payload)continue;
      const result=await documentRequest(intent,`/workspaces/${createdId}/events`,{id:crypto.randomUUID(),revision:prepared.revision,type,payload});
      if(!result)return null;
      // The complete next native response owns its own body. End the prior
      // response borrow only after the caller and lineage map have replaced it.
      const previous=prepared;prepared=result.workspace||await documentRequest(intent,`/workspaces/${createdId}`);
      publicationOwner?.releaseDocumentResponse(previous);
      if(!prepared)return null;
      if(prepared.id!==createdId)throw new Error('The prepared document does not match the created workspace.');
    }
    return prepared;
  }
  async function finishDocumentCreation(intent,prepared,notice,{closeModal=true}={}){
    // Keep completed background records discoverable even after focus changed.
    let listUnavailable=false;
    try{await refreshDocumentList(intent);}catch{listUnavailable=true;}
    if(!prepared||!documentIntentCurrent(intent))return false;
    setHistoryIndex(null);setPlaying(false);accept(prepared);
    // accept's deliberate workspace handoff invalidates navigation/modal owners.
    // Rebase only synchronously after this owned accept, never after an await.
    intent.workspaceId=prepared.id;intent.generation=loadGeneration.current;intent.session=captureModalSession();
    if(!documentIntentCurrent(intent))return false;
    setActiveAnalysis(null);
    if(closeModal)setModal(null);
    setNotice(notice+(listUnavailable?' Workspace list refresh failed; the saved document is retained.':''));return true;
  }
  async function copyDocument(){
    let intent;
    try{intent=beginDocumentSubmission('Copying document');if(!intent)return;const prepared=await documentRequest(intent,`/workspaces/${intent.workspaceId}/copy`,{});await finishDocumentCreation(intent,prepared,'Copy saved in your workspaces.',{closeModal:false});}
    catch(error){if(intent)await refreshDocumentList(intent).catch(()=>{});if(!intent||documentIntentCurrent(intent))fail(error.message);}
    finally{releaseDocumentSubmission(intent);}
  }
  async function copySavedAnnotationRegion({index,region,scope,recover=false}){
    let intent;
    try{
      const scopeCurrent=()=>recover?scope?.isOwnerCurrent?.()===true:scope?.isCurrent(index,region)===true;
      if(!savedRegionOriginal||historyIndex!==null||!scopeCurrent())throw new Error('Inspect this saved annotation region in the live workspace again.');
      const current=workRef.current;
      if(!recover&&current?.state?.annotationLibrary?.[index]!==region)throw new Error('This saved annotation region changed. Inspect it again.');
      const retained=savedRegionOriginal.inspect();
      if(recover&&retained.status!=='retained')throw new Error('The original copy request is unavailable.');
      if(!recover&&retained.status!=='empty')throw new Error('An original copy request is retained. Recover that original before creating another copy.');
      const sourceRevision=current.revision;
      const occurrence=recover?{revision:retained.revision,index:retained.index,sequenceRevisionId:retained.sequenceRevisionId}:{revision:current.revision,index,sequenceRevisionId:region.sequenceRevision?.id};
      const sourceState=current.state,sourceOwner=current.owner,sourceRole=current.roles?.[user?.id];
      if(!scopeCurrent()||workRef.current!==current)throw new Error('The workspace changed. Inspect this saved annotation region again.');
      intent=beginDocumentSubmission('Copying saved annotation region');if(!intent)return;
      const token=recover?retained.token:savedRegionOriginal.prepare(occurrence,crypto.randomUUID());
      const payload=token&&savedRegionOriginal.request(token);
      const sameSource=()=>workRef.current===current&&current.state===sourceState&&current.revision===sourceRevision&&(recover||current.state.annotationLibrary?.[index]===region&&region.sequenceRevision?.id===occurrence.sequenceRevisionId)&&current.owner===sourceOwner&&current.roles?.[intent.actor]===sourceRole;
      // beginDocumentSubmission deliberately advances the old scope generation.
      // Its captured document intent owns that advance; source and occurrence
      // must still match after every external persistence subscriber callback.
      if(!payload||!documentIntentCurrent(intent)||!sameSource()||!savedRegionOriginal.request(token))throw new Error('The original copy request could not be saved safely. No new copy was submitted.');
      const prepared=await documentRequest(intent,`/workspaces/${intent.workspaceId}/copy`,payload);
      if(!prepared)return;
      const receipt=prepared.savedAnnotationRegionCopy,original=payload.savedAnnotationRegion;
      if(!receipt||receipt.schema!=='biolens-saved-annotation-region-copy/1'||receipt.actor!==intent.actor||receipt.sourceWorkspaceId!==intent.workspaceId||receipt.operationId!==payload.operationId||receipt.sourceRevision!==original.revision||receipt.index!==original.index||receipt.sequenceRevisionId!==original.sequenceRevisionId||prepared.id===intent.workspaceId)throw new Error('The copy response did not confirm the original saved-region request. The original request remains retained.');
      if(!savedRegionOriginal.confirmed(token))throw new Error('The copy was saved, but its local original request could not be cleared. Recover the same original request.');
      await finishDocumentCreation(intent,prepared,'Retained DNA and annotations copied to a separate workspace. Original source provenance was not recorded.',{closeModal:false});
    }catch(error){if(intent)await refreshDocumentList(intent).catch(()=>{});if(!intent||documentIntentCurrent(intent))fail(error.message);}
    finally{releaseDocumentSubmission(intent);}
  }
  async function publishSimulation(payload){
    let intent;
    try{
      if(historyIndex!==null)throw new Error('Return to live before creating a construct.');
      const captured=structuredClone(payload);intent=beginDocumentSubmission('Creating simulation');if(!intent)return;
      const prepared=await prepareCreatedDocument(intent,{name:captured.name,load:captured,view:captured.focus?{center:(captured.focus.start0+captured.focus.end0)/2,span:Math.max(72,captured.focus.end0-captured.focus.start0),sceneLevel:'sequence'}:null});
      if(await finishDocumentCreation(intent,prepared,'Simulation saved in a separate construct.',{closeModal:false}))activatePanel('explore');
    }catch(error){if(intent)await refreshDocumentList(intent).catch(()=>{});if(!intent||documentIntentCurrent(intent))fail(error.message);}
    finally{releaseDocumentSubmission(intent);}
  }
  async function openSequenceProposal(sequence,name,manifest) {
    if(historyIndex!==null)throw new Error('Return to live before creating a construct.');
    const captured=structuredClone({sequence,name,manifest});
    applyAction(initialState(),{id:'validate-proposal',type:'load',payload:{genome:'custom',chrom:'candidate',start:0,sequence}});
    const intent=beginDocumentSubmission('Creating proposal');if(!intent)return;
    try{
      const prepared=await prepareCreatedDocument(intent,{name:captured.name,load:{genome:'custom',chrom:'candidate',start:0,sequence:captured.sequence,source:`Sequence proposal from run ${captured.manifest?.id||'unknown'}`},analysis:{kind:'sequence-proposal',input:{originWorkspace:captured.manifest?.workspaceId,runId:captured.manifest?.id},result:{sequence:captured.sequence},manifest:captured.manifest}});
      if(await finishDocumentCreation(intent,prepared,'Candidate opened in a separate construct; the original DNA is unchanged.',{closeModal:false}))activatePanel('explore');
    }catch(error){await refreshDocumentList(intent).catch(()=>{});if(documentIntentCurrent(intent))throw error;}
    finally{releaseDocumentSubmission(intent);}
  }
  async function importData(input) {
    const {format,text,name,preview,context}=structuredClone(input),intent=beginDocumentSubmission('Importing data');if(!intent)return;let prepared;
    try{
    if (format === "project") { await verifyProjectArchive(preview.project); prepared=await documentRequest(intent,"/workspaces/import", preview.project); }
    else if (format === "fasta") {
      for (const item of preview.sequences) {
        if(prepared){intent.createdWorkspaces?.delete(prepared.id);publicationOwner?.releaseDocumentResponse(prepared);prepared=null;}
        prepared=await prepareCreatedDocument(intent,{name:item.id||name,load:{genome:'custom',chrom:item.id,start:0,sequence:item.sequence,source:'FASTA import',tracks:[]}});
        if(!prepared)return;
      }
    } else {
      if(user&&workRef.current?.owner!==user.id&&workRef.current?.roles?.[user.id]==='viewer')throw new Error('This project is read-only. Import intervals into your own copy.');
      if(!context||context.workspaceId!==workRef.current?.id||context.revision!==workRef.current.revision)throw new Error('Workspace changed. Preview this import again.');
      const result = await documentRequest(intent,`/workspaces/${context.workspaceId}/import-tracks`, { format, text, name, revision:context.revision, context });
      if(!result)return;
      if(documentActorCurrent(intent)&&workRef.current?.id===context.workspaceId){
        if(publicationOwner?.nativeTrackCanonicalStatus?.(result.workspace)==='metadata-conflict')intent.refreshAfterRelease={workspace:workRef.current,generation:loadGeneration.current};
        else accept(result.workspace);
      }
      await refreshDocumentList(intent);
      if(documentIntentCurrent(intent)){setModal(null);setNotice('Import saved with its coordinate convention and source.');}return;
    }
    if(format==='project'&&prepared?.schema==='biolens-durable-import-receipt/1'&&typeof reloadImportedWorkspace==='function'){
      if(documentIntentCurrent(intent)){const reloading=reloadImportedWorkspace(prepared,{isCurrent:()=>documentIntentCurrent(intent),oldWorkspaceId:intent.workspaceId,oldRevision:workRef.current?.revision});if(reloading!==true){await refreshDocumentList(intent).catch(()=>{});if(documentIntentCurrent(intent))setModal(null);}}
      else setNotice('Imported workspace saved. Open it from your workspaces when ready.');
      return;
    }
    await finishDocumentCreation(intent,prepared,'Import saved with its coordinate convention and source.');
    }catch(error){await refreshDocumentList(intent).catch(()=>{});if(documentIntentCurrent(intent))throw error;}
    finally{releaseDocumentSubmission(intent);}
  }
  async function newDocument() {
    let intent;
    try {
      const newSequencePreview=readNewSequencePreview();
      if(newSequencePreview.error)throw new Error(newSequencePreview.error);
      const captured=structuredClone({preview:newSequencePreview,name:newName});intent=beginDocumentSubmission('Creating sequences');if(!intent)return;let prepared;
      for(const record of captured.preview.records){
        if(prepared){intent.createdWorkspaces?.delete(prepared.id);publicationOwner?.releaseDocumentResponse(prepared);prepared=null;}
        prepared=await prepareCreatedDocument(intent,{name:captured.preview.fasta?record.id:captured.name,load:{sequence:record.sequence,genome:'custom',chrom:record.id,start:0,source:captured.preview.fasta?'FASTA import':'Custom sequence'},view:{center:Math.max(36,record.sequence.length/2),span:Math.max(12,Math.min(72,record.sequence.length))}});
        if(!prepared)return;
      }
      await finishDocumentCreation(intent,prepared,'Created sequences saved in your workspaces.');
    } catch (e) {
      if(intent)await refreshDocumentList(intent).catch(()=>{});
      if(!intent||documentIntentCurrent(intent))fail(e.message);
    }
    finally{releaseDocumentSubmission(intent);}
  }
  return {beginDocumentSubmission,releaseDocumentSubmission,documentInputIntent,captureDocumentIntent,documentActorCurrent,documentIntentCurrent,documentRequest,refreshDocumentList,prepareCreatedDocument,finishDocumentCreation,copyDocument,copySavedAnnotationRegion,publishSimulation,openSequenceProposal,importData,newDocument};
}
