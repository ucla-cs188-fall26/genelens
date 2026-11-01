import {createWorkspaceNavigation as buildWorkspaceNavigation} from './workspace-navigation.js';
import {createWorkspaceViewCommands as buildWorkspaceViewCommands} from './workspace-view-commands.js';
import {createWorkspaceScience as buildWorkspaceScience} from './workspace-science.js';
import {createWorkspaceAnnotationCommands as buildWorkspaceAnnotationCommands} from './workspace-annotation-commands.js';
import {createWorkspaceRevisionCommands as buildWorkspaceRevisionCommands} from './workspace-revision-commands.js';
import {createAnnotationManagerCommands as buildAnnotationManagerCommands} from './workspace-annotation-manager-commands.js';
import {createAutomaticResultCommands as buildAutomaticResultCommands} from './workspace-automatic-result-commands.js';
import {createEvidenceRecordCommands as buildEvidenceRecordCommands} from './workspace-evidence-record-commands.js';
import {createWorkspaceDraftCommands as buildWorkspaceDraftCommands} from './workspace-editor-controller.js';
import {bindFollowLocalCommands,followViewPatchTakesControl} from '../shared/follow-input-intent.js';

// One local semantic boundary: remote publication/ACK processing does not enter it.
// The original domain factories still own source, permission and operation guards.
export function createLocalWorkspaceCommandFactories(stopFollowing) {
  const localCommands=(commands,names)=>bindFollowLocalCommands(commands,names,stopFollowing);
  const createWorkspaceNavigation=input=>localCommands(buildWorkspaceNavigation(input),['navigate','organismChange','restoreWorkingTarget','frameWorkingDNA','frameOpenedDNA']);
  const createWorkspaceViewCommands=input=>{
    const commands=buildWorkspaceViewCommands(input);
    return {...localCommands(commands,['zoom','resetHeadOn','panGenome','pinchView','pinchChromosome']),updateView:patch=>{if(followViewPatchTakesControl(patch))stopFollowing();return commands.updateView(patch);}};
  };
  const createWorkspaceAnnotationCommands=input=>{
    const commands=buildWorkspaceAnnotationCommands(input);
    return {...localCommands(commands,['selectFeature','sceneSelectFeature','placePin','selectIntervals','selectGraphicalIntervals','annotate','prepareExactRange','annotateExact']),selectRange:(next,...args)=>{
      // A layout/caret restoration can emit an unchanged native selection.
      // Actual same-target pointer ownership is handled by capture instead.
      if(next?.start!==input.range?.start||next?.end!==input.range?.end)stopFollowing();
      return commands.selectRange(next,...args);
    },previewExactRange:next=>{
      if(next?.start!==input.range?.start||next?.end!==input.range?.end)stopFollowing();
      return commands.previewExactRange(next);
    }};
  };
  const createWorkspaceRevisionCommands=input=>localCommands(buildWorkspaceRevisionCommands(input),['undo','confirmVersionRestore','resolvePreservedConflict','applyPreparedConflict','selectNamedVersion']);
  const createWorkspaceDraftCommands=input=>{
    const commands=buildWorkspaceDraftCommands(input);
    return {...localCommands(commands,['applyEdit']),editDNA:(payload,options)=>{if(!options?.retry)stopFollowing();return commands.editDNA(payload,options);}};
  };
  const createWorkspaceScience=input=>localCommands(buildWorkspaceScience(input),['applySequenceProposal','focusAnalysisResult','showGuides']);
  const createAnnotationManagerCommands=input=>localCommands(buildAnnotationManagerCommands(input),['onAction','onFocus','onEditNote','onReturnWorking']);
  const createAutomaticResultCommands=input=>localCommands(buildAutomaticResultCommands(input),['onSelect','focus']);
  const createEvidenceRecordCommands=input=>localCommands(buildEvidenceRecordCommands(input),['select','focus']);
  return {createWorkspaceNavigation, createWorkspaceViewCommands, createWorkspaceAnnotationCommands, createWorkspaceRevisionCommands, createWorkspaceDraftCommands, createWorkspaceScience, createAnnotationManagerCommands, createAutomaticResultCommands, createEvidenceRecordCommands};
}
