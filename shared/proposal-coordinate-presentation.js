import {humanSequenceTarget} from './human-sequence-target.js';
import {coordinateBoundaryDescription} from './advanced-coordinate-draft.js';

// replacementDifference indexes run.inputs.sequence, not state.sequence or a
// reference locus. Never add a workspace offset or infer an apply capability.
export function proposalDifferenceLabel(proposal){
 const difference=proposal?.difference,length=proposal?.original?.length;
 if(typeof proposal?.original!=='string'||!difference||!Number.isSafeInteger(difference.start)||!Number.isSafeInteger(difference.end)||difference.start<0||difference.end<difference.start||difference.end>length)return null;
 if(difference.removed===''&&difference.inserted==='')return 'No sequence change in the original input';
 if(difference.start===difference.end){const boundary=coordinateBoundaryDescription(difference.start,length);return boundary===null?null:length===0?'Original-input insertion into the empty sequence':`Original-input insertion ${boundary}`;}
 const target=humanSequenceTarget(difference.start,difference.end);return target?`Original-input ${target.label}`:null;
}
