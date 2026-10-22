import {enabledTrackIntents} from './browsing.js';
import {evidenceSourceIdentity,selectCoreEvidence} from './evidence-source-identity.js';
// Read roles do not mutate saved enabled intent or make an implicit overlay visible.
export function resolveEvidenceSourceIntents({state,assembly,catalog=[],geneSource=null}){
 const enabled=enabledTrackIntents(state,assembly),intents=[...enabled],enabledIds=enabled.map(item=>item.id),contextIds=[];
 const identity=item=>{const source=evidenceSourceIdentity(item);return source&&JSON.stringify([source,item.sourceVersion??null]);};
 const eligible=item=>item&&item.assembly===assembly&&item.source==='UCSC'&&item.compatibility?.state==='available'&&item.compatibility?.renderer==='gene'&&identity(item);
 const gene=geneSource??selectCoreEvidence(catalog.filter(eligible)).find(item=>item.kind==='genes');
 if(!eligible(gene))return {intents,enabledIds,contextIds,status:'unavailable',reason:'No compatible configured gene source is available; no source substitution was made.'};
 const matching=enabled.find(item=>identity(item)===identity(gene));
 if(matching)contextIds.push(matching.id);
 else{let id=gene.id;if(intents.some(item=>item.id===id))id='implicit-gene:'+id;if(intents.some(item=>item.id===id))throw Error('Ambiguous implicit gene source identity.');intents.push({...gene,id,catalogId:gene.catalogId||gene.id});contextIds.push(id);}
 return {intents,enabledIds,contextIds,status:'resolved',reason:null};
}
