import {api} from './api.js';
import {proposalApplicability} from '../shared/analysis-binding.js';
import {resolveResultNavigation} from '../shared/result-navigation.js';
import {createRunSnapshotInspection} from '../shared/run-snapshot-inspection.js';

export function createWorkspaceScience({work,user,state,historyIndex,readCommittedHistory=()=>historyIndex,readOnlyProject,draftPending,actionStatus,workRef,statusIdentity,loadGeneration,isCurrentModalSession,action,editDNA,frameWorkingDNA,navigate,loadRegion,activatePanel,setActiveAnalysis,setRunSnapshotInspection,setReplayView,setPanel,setMenuOpen,setContextMenu,setNotice,fail}){
  async function recordAnalysis(type,payload,originId=work.id) {
    if(!user?.id||statusIdentity.current?.userId!==user.id)throw new Error('The account changed. The completed result remains available for inspection.');
    if(historyIndex!==null)throw new Error('Replay cannot submit or record scientific computation.');
    if(originId===workRef.current?.id)return action(type,payload);
    const original=await api(`/workspaces/${originId}`);
    if(statusIdentity.current?.userId!==user.id)throw new Error('The account changed. The completed result remains available for inspection.');
    if(user&&original.owner!==user.id&&original.roles?.[user.id]==='viewer')throw new Error('This project is read-only. The completed result remains available for inspection.');
    return api(`/workspaces/${originId}/events`,{id:crypto.randomUUID(),revision:original.revision,type,payload});
  }
  async function applySequenceProposal(proposal) {
    const current=workRef.current;
    if(historyIndex!==null||readOnlyProject||draftPending||actionStatus.getSnapshot().pending||!current||current.id!==work.id||proposal.workspaceId&&proposal.workspaceId!==current.id)throw new Error('Finish the active draft and return to the original live working construct before applying a proposal.');
    const applicability=proposalApplicability({source:proposal.source},current.state);
    if(!proposal.canApply||!applicability.applicable||proposal.original!==current.state.sequence)throw new Error(applicability.reason||'Proposal input no longer matches the working construct.');
    const difference=proposal.difference;
    if(!difference||proposal.original.slice(0,difference.start)+difference.inserted+proposal.original.slice(difference.end)!==proposal.candidate)throw new Error('Proposal difference does not reconstruct its candidate.');
    if(proposal.candidate===proposal.original){setNotice('The candidate already matches the working DNA.');return;}
    const actor=user?.id,owner=current.id,generation=loadGeneration.current;
    await editDNA({start:difference.start,end:difference.end,sequence:difference.inserted},{expectedSequence:proposal.original});
    if(statusIdentity.current?.userId===actor&&workRef.current?.id===owner&&loadGeneration.current===generation)setNotice('Reviewed sequence proposal applied as one undoable edit.');
  }
  function scientificToolError(message,session){
    if(statusIdentity.current?.userId===user?.id&&workRef.current?.id===work?.id&&(!session||isCurrentModalSession(session)))fail(message);
  }
  async function focusAnalysisResult(target,run,result){
    const actor=user?.id;
    const ownsContext=()=>workRef.current?.id===work.id&&statusIdentity.current?.userId===actor&&readCommittedHistory()===historyIndex;
    if(!ownsContext())return;
    const plan=resolveResultNavigation({target,run,state:historyIndex===null?work.state:state,workspaceId:work.id,historyIndex,draftPending});
    if(plan.kind==='unavailable')return fail(plan.reason);
    if(plan.kind==='source-snapshot'){
      const inspection=createRunSnapshotInspection({manifest:run,result},target,work.id);
      if(inspection.status!=='available')return fail(inspection.reason);
      setRunSnapshotInspection({workspaceId:work.id,inspection});return;
    }
    if(plan.kind==='local-frame'){
      if(historyIndex!==null)setReplayView(previous=>({...state.view,...previous,...plan.view}));else{
        frameWorkingDNA({...plan.view,panel:'explore'});
        setPanel('explore');setMenuOpen(false);setContextMenu(null);return;
      }
    }else{
      const originWorkspace=work.id,navigationGeneration=loadGeneration.current+1;
      try{await navigate({genome:plan.assembly,chrom:plan.contig,start:plan.start,end:plan.end,name:'Result source context',details:{runId:run?.id,intervals:plan.intervals,unmappedBases:plan.unmappedBases,interpretation:plan.reason||'Explicit supplied reference anchor'}});}catch(error){if(ownsContext()&&loadGeneration.current===navigationGeneration)fail(error.message);return;}
      if(!ownsContext()||workRef.current?.id!==originWorkspace||loadGeneration.current!==navigationGeneration)return;
      if(plan.reason)setNotice(`${plan.reason} ${plan.intervals.length} mapped intervals; ${plan.unmappedBases} unmapped bases omitted.`);
    }
    if(historyIndex===null)activatePanel('explore');
  }
  function inspectRun(manifest,result){if(manifest?.workspaceId===workRef.current?.id)setActiveAnalysis({manifest,result});}
  async function showGuides(guides) {
                  const g =
                    guides.find(
                      (g) =>
                        Number.isFinite(g.position) &&
                        (!g.chrom || g.chrom === state.chrom),
                    ) || guides[0];
                  if (!g || !Number.isFinite(g.position))
                    return fail(
                      "Selected guides need genomic positions to display them.",
                    );
                  if (
                    (g.chrom && g.chrom !== state.chrom) ||
                    g.position < state.start ||
                    g.position + 23 > state.end
                  ) {
                    if (state.genome === "custom")
                      return fail("This guide is outside the custom sequence.");
                    await loadRegion(
                      state.genome,
                      g.chrom || state.chrom,
                      Math.max(0, g.position - 30),
                      g.position + 100,
                      72,
                    );
                  }
                  await action("view", {
                    center: g.position + 11,
                    span: 72,
                    rotation: 0,
                    sceneLevel: "sequence",
                    camera: null,
                  });
                  await action("overlay", { key: "crispr", enabled: true });
                  setPanel("explore");
                }
  return {recordAnalysis,applySequenceProposal,scientificToolError,focusAnalysisResult,inspectRun,showGuides};
}
