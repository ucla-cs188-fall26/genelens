import {evidenceOverlaps} from '../shared/evidence-boundary.js';
// Adopts only the existing entry allocation; no copied feature array, second
// projection or independent grant. Entry retirement releases this lease first.
export function createSceneEvidenceBacking({track,projection,output,limit,isCurrent}){
 const features=track.features;
 if(!Number.isSafeInteger(limit)||limit<1||!Array.isArray(features)||Object.getPrototypeOf(features)!==Array.prototype||features.length>limit||projection.signal||projection.visible.length!==features.length||projection.projected.length!==features.length||output.features.length!==features.length)return null;
 for(let index=0;index<features.length;index++){const feature=features[index];if(feature?.mappedSegments||projection.visible[index]!==feature||projection.projected[index]!==feature||output.features[index]!==feature)return null;}
 let held={track,projection,output,isCurrent,features,rows:features.length};
 return {covers(min,max){const capture=held;if(!capture||capture.isCurrent()!==true||held!==capture||!Number.isFinite(min)||!Number.isFinite(max)||max<=min||capture.track.features!==capture.features||capture.features.length!==capture.rows)return false;for(let index=0;index<capture.rows;index++){const feature=capture.features[index];if(capture.projection.visible[index]!==feature||capture.projection.projected[index]!==feature||capture.output.features[index]!==feature||!evidenceOverlaps(feature,min,max,capture.track.viewportCoverage?.sourceEnd))return false;}return held===capture&&capture.isCurrent()===true&&held===capture;},release(){held=null;}};
}
