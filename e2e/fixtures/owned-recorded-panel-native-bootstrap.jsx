import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {api} from '../../src/api.js';
import OptimizationPanel from '../../src/OptimizationPanel.jsx';
import ResearchPanel from '../../src/ResearchPanel.jsx';
import {evidenceRuntimePolicy} from '../../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor} from '../../shared/evidence-resource-governor.js';
import {createWorkspacePublicationController} from '../../src/workspace-publication-controller.js';
import {prepareOwnedRecordedInspectionPublisher,readOwnedRecordedInspectionRenderers} from '../../src/owned-recorded-inspection-publisher.js';
import {activateWorkspaceFieldActor,workspaceFieldStore as store} from '../../src/workspace-field-owner.js';
import '../../src/styles.css';
import '../../src/studio.css';
import '../../src/spec2.css';
import '../../src/v4.css';
import '../../src/v5.css';

// Test-only native DOM host for the ORIGINAL complete panel. No App/scene is
// mounted, no capability is synthesized and no source registration is exposed.
export async function mountOwnedRecordedPanelFixture({element,panel,workspaceId}){
 if(!(element instanceof HTMLElement)||!['optimization','research'].includes(panel)||typeof workspaceId!=='string'||!workspaceId)throw TypeError('Original panel and actual workspace required.');
 const {user}=await api('/auth/me');if(!user?.id)throw Error('A genuine authenticated browser session is required.');
 const authRef={current:{phase:'verified',userId:user.id}},statusRef={current:{userId:user.id}},workRef={current:null},loadRef={current:0},policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),publication=createWorkspacePublicationController({authRef,statusRef,workRef,loadRef,policy:policy.evidence});
 let alive=true,root,publisher,unsubscribe;const unmountedConsumers=new Set();
 const keepUnpresentedConsumers=()=>{const selected=store.recordedSelection(),renderers=selected&&readOwnedRecordedInspectionRenderers(selected.value);if(renderers){if(renderers.appRenderer)unmountedConsumers.add(renderers.appRenderer);if(renderers.sceneRenderer)unmountedConsumers.add(renderers.sceneRenderer);}};
 const cleanup=()=>{if(!alive)return;alive=false;window.removeEventListener('pagehide',cleanup);if(root)flushSync(()=>root.unmount());keepUnpresentedConsumers();unsubscribe?.();store.releaseRecordedSelection(store.recordedSelection());for(const holder of unmountedConsumers)holder.release();unmountedConsumers.clear();publisher?.release();publication.retire();governor.dispose();activateWorkspaceFieldActor(null);};
 try{
  publication.bindGovernor(governor);const work=await publication.read('/workspaces/'+encodeURIComponent(workspaceId),{isCurrent:()=>alive});const acceptance=publication.prepareAccept(work);if(!acceptance)throw Error('Original native workspace was not admitted.');loadRef.current++;workRef.current=work;if(!acceptance.commit())throw Error('Original native workspace acceptance was retired.');
  activateWorkspaceFieldActor(user.id);publisher=await prepareOwnedRecordedInspectionPublisher({workspace:work,publicationOwner:publication,panel});unsubscribe=store.subscribeRecordedSelection(keepUnpresentedConsumers);
  const readOnly=work.owner!==user.id&&work.roles?.[user.id]==='viewer',Component=panel==='research'?ResearchPanel:OptimizationPanel;
  function OriginalPanelHost(){
   const [errors,setErrors]=useState([]),fail=message=>setErrors(previous=>[...previous,String(message)]),unexpected=name=>()=>{throw Error('Unexpected '+name+' in a focus-only native fixture.');};
   return React.createElement('div',{className:'app studio-app spec2-app layout-studio','data-theme':'dark'},React.createElement('div',{className:'tool-drawer',style:{top:8,bottom:8,left:8,right:8,width:'auto'}},errors.map((message,index)=>React.createElement('p',{key:index,role:'alert'},message)),React.createElement(Component,{state:work.state,workspaceId:work.id,workspaceRevision:work.revision,actorId:user.id,annotationUserId:user.id,readOnly,mutationsAllowed:false,requireOwnedInspection:true,recordedInspection:publisher,readRecordedWorkspace:()=>workRef.current,onError:fail,onRecord:unexpected('scientific publication'),onInspectRun:unexpected('legacy inspection publication'),onPublishSimulation:unexpected('App scene publication'),onAnnotate:unexpected('annotation publication'),onApplyProposal:unexpected('proposal application'),onCreateProposal:unexpected('proposal creation'),onShowGuides:unexpected('App guide publication'),onFocus:unexpected('App scene focus')})));
  }
  root=createRoot(element);flushSync(()=>root.render(React.createElement(OriginalPanelHost)));element.setAttribute('data-owned-panel-ready','true');window.addEventListener('pagehide',cleanup,{once:true});return cleanup;
 }catch(error){cleanup();throw error;}
}
