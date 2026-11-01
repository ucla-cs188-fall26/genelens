import {evidenceOverlaps} from '../shared/evidence-boundary.js';
// Adopts only the existing entry allocation; no copied feature array, second
// projection or independent grant. Entry retirement releases this lease first.
// A computation-identity check, NOT source admission. The caller still owns
// the same current entry/source. Larger/aggregated or mutable signals decline.
function exactImmutableSignal(track,features,scaleTrack){
 const plain=value=>value&&typeof value==='object'&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
 const data=(value,key)=>{const field=Object.getOwnPropertyDescriptor(value,key);return field?Object.hasOwn(field,'value'):!(key in value);};
 if(scaleTrack!==track||!plain(track)||!Object.isFrozen(track)||!Object.isFrozen(features))return false;
 for(const key of ['features','id','kind','type','source','sourceVersion','versionStatus','scaleLock'])if(!data(track,key))return false;
 for(const key of ['filter','reduce','map',Symbol.iterator])if(Object.hasOwn(features,key))return false;
 if(typeof track.kind!=='string'||track.type!=null&&typeof track.type!=='string')return false;
 for(const key of ['id','source','sourceVersion','versionStatus'])if(track[key]!=null&&typeof track[key]!=='string')return false;
 const scale=track.scaleLock;if(scale!=null&&(!Array.isArray(scale)||Object.getPrototypeOf(scale)!==Array.prototype||!Object.isFrozen(scale)||scale.length!==2||!data(scale,'0')||!data(scale,'1')||Object.hasOwn(scale,'every')||!Number.isFinite(scale[0])||!Number.isFinite(scale[1])))return false;
 for(const row of features){if(!plain(row)||!Object.isFrozen(row)||!data(row,'start')||!data(row,'end')||!data(row,'value')||'mappedSegments' in row||!Number.isFinite(row.start)||!Number.isFinite(row.end)||row.value!==null&&!Number.isFinite(row.value))return false;}
 return true;
}
export function createSceneEvidenceBacking({track,projection,output,limit,isCurrent,scaleTrack=track}){
 const features=track.features;
 if(!Number.isSafeInteger(limit)||limit<1||!Array.isArray(features)||Object.getPrototypeOf(features)!==Array.prototype||features.length>limit||projection.signal&&!exactImmutableSignal(track,features,scaleTrack)||projection.visible.length!==features.length||projection.projected.length!==features.length||output.features.length!==features.length)return null;
 for(let index=0;index<features.length;index++){const feature=features[index];if(feature?.mappedSegments||projection.visible[index]!==feature||projection.projected[index]!==feature||output.features[index]!==feature)return null;}
 let held={track,projection,output,isCurrent,features,rows:features.length};
 return {covers(min,max){const capture=held;if(!capture||capture.isCurrent()!==true||held!==capture||!Number.isFinite(min)||!Number.isFinite(max)||max<=min||capture.track.features!==capture.features||capture.features.length!==capture.rows)return false;for(let index=0;index<capture.rows;index++){const feature=capture.features[index];if(capture.projection.visible[index]!==feature||capture.projection.projected[index]!==feature||capture.output.features[index]!==feature||!evidenceOverlaps(feature,min,max,capture.track.viewportCoverage?.sourceEnd))return false;}return held===capture&&capture.isCurrent()===true&&held===capture;},release(){held=null;}};
}
