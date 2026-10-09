import {projectEvidenceData,projectAutomaticLayer} from './automatic-presentation.js';
import {AUTOMATIC_PRESENTATION_GATE} from './automatic-scene-gate.js';

// Immutable inputs. Retain only the previous call's visited layers (at most four).
// Original eligibility and ordered merges always execute, including cache hits.
export function createAutomaticProjectionReader(publisher=null){
  let previous=new Map();
  return (context,result)=>{
    const next=new Map(),source=result?.source,owner=result?.owner;
    const data=projectEvidenceData(context,result,(key,layer)=>{
      const old=previous.get(key);
      const entry=old&&old.layer===layer&&old.source===source&&old.owner===owner
        ?old:{layer,source,owner,track:{...projectAutomaticLayer(key,layer,source),...(publisher?{[AUTOMATIC_PRESENTATION_GATE]:{isCurrent:()=>publisher.isSceneLayerActive(owner,source,key,layer),subscribe:listener=>publisher.subscribeScene(listener)}}:{})}};
      next.set(key,entry);return entry.track;
    });
    previous=next;
    return data;
  };
}
