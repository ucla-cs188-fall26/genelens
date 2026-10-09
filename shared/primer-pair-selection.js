import {projectTranscriptPrimer} from './transcript-primer-projection.js';
import {AUTOMATIC_PRESENTATION_GATE} from './automatic-scene-gate.js';

// A presentation capability, never a saved editing range or an executable input.
const BINDING=Symbol('selected primer pair source');
const PARTS=['forward','reverse','amplicon'];
const COLORS={forward:'#67e8f9',reverse:'#f9a8d4',amplicon:'#fcd34d'};
export function selectPrimerPair(result,candidate){
  const source=result?.source,layer=result?.primers;
  if(!source||!layer?.candidates?.includes(candidate)||!['project','reference'].includes(source.domain))return null;
  let parts;
  if(candidate.coordinateDomain==='transcript'){
    const mapped=projectTranscriptPrimer(candidate,layer.templateContext,{domain:source.domain,expectedSource:source});
    if(mapped.status!=='ready')return null;
    parts=Object.fromEntries(PARTS.map(part=>[part,{...mapped.parts[part],segments:mapped.parts[part].segments.map(segment=>({...segment,start:segment.start+(source.domain==='project'?source.start:0),end:segment.end+(source.domain==='project'?source.start:0)}))}]));
  }else{
    if(PARTS.some(part=>!Number.isInteger(candidate[part]?.start)||!Number.isInteger(candidate[part]?.end)||candidate[part].start<0||candidate[part].end<=candidate[part].start||candidate[part].end>source.sequence.length))return null;
    parts=Object.fromEntries(PARTS.map(part=>[part,{omittedBases:0,complete:true,totalBases:candidate[part].end-candidate[part].start,segments:[{...candidate[part],id:`${candidate.id}:${part}:selected`,start:source.start+candidate[part].start,end:source.start+candidate[part].end,strand:part==='reverse'?'-':'+',part}]}]));
  }
  const segments=PARTS.flatMap(part=>parts[part].segments);
  return {kind:'Primer pair presentation',name:`Selected primer pair ${candidate.id}`,candidateId:candidate.id,genome:source.genome,chrom:source.chrom,domain:source.domain,start:Math.min(...segments.map(x=>x.start)),end:Math.max(...segments.map(x=>x.end)),presentationOnly:true,parts,
    description:'Presentation envelope only; analysis target and editable selection are unchanged. Binding sites and amplicon are shown as separate mapped segments; omitted bases are not invented.',
    details:{candidateId:candidate.id,template:layer.template,transcriptId:layer.templateContext?.transcriptId,omittedBases:Object.fromEntries(PARTS.map(part=>[part,parts[part].omittedBases]))},
    [BINDING]:{owner:result.owner,source,layer}};
}
export function selectedPrimerTracks(selection,result,{publisher,workspaceId,historyIndex,draftPending}){
  const binding=selection?.[BINDING];
  if(!binding||historyIndex!==null||draftPending||binding.owner!==workspaceId||result?.owner!==binding.owner||result.source!==binding.source||result.primers!==binding.layer)return [];
  const gate={isCurrent:()=>publisher.isSceneLayerActive(binding.owner,binding.source,'primers',binding.layer),subscribe:listener=>publisher.subscribeScene(listener)};
  if(!gate.isCurrent())return [];
  return PARTS.map(part=>{
    const mapped=selection.parts[part],strand=mapped.segments[0]?.strand;
    const title=part==='forward'?'Forward binding':part==='reverse'?'Reverse binding':'Amplicon';
    return {id:`selected-primer-${part}`,kind:'custom',presentation:'primer-pair-selection',color:COLORS[part],label:`Selected pair · ${title} ${strand==='-'?'←':strand==='+'?'→':''} (${strand||'unresolved'}) · ${mapped.segments.length} segments${mapped.omittedBases?` · ${mapped.omittedBases} unmapped bases omitted`:''}`,source:'Selected local primer geometry (not experimentally validated)',status:mapped.complete?'complete':'partial',[AUTOMATIC_PRESENTATION_GATE]:gate,
      features:mapped.segments.map(segment=>({...segment,name:`Selected ${title} ${segment.strand==='-'?'←':'→'} · ${selection.candidateId}`,kind:'Primer pair presentation',presentationOnly:true,candidateId:selection.candidateId,description:selection.description,[AUTOMATIC_PRESENTATION_GATE]:gate}))};
  });
}
export function primerPresentationColor(track,fallback){return track.presentation==='primer-pair-selection'?COLORS[track.id?.replace('selected-primer-','')]||fallback:fallback;}
