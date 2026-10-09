import {projectEvidenceData,projectAutomaticLayer} from './automatic-presentation.js';

// Immutable inputs. Retain only the previous call's visited layers (at most four).
// Original eligibility and ordered merges always execute, including cache hits.
export function createAutomaticProjectionReader(){
  let previous=new Map();
  return (context,result)=>{
    const next=new Map(),source=result?.source,owner=result?.owner;
    const data=projectEvidenceData(context,result,(key,layer)=>{
      const old=previous.get(key);
      const entry=old&&old.layer===layer&&old.source===source&&old.owner===owner
        ?old:{layer,source,owner,track:projectAutomaticLayer(key,layer,source)};
      next.set(key,entry);return entry.track;
    });
    previous=next;
    return data;
  };
}
