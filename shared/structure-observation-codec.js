import {inputHash,canonicalInput} from './analysis-run.js';
import {assertArchiveBounds} from './archive-format.js';
const residueKeys=['index','aminoAcid','codon','bases'];
const residueList='biolens-structure-residue-list-ref/1',positionList='biolens-structure-position-list-ref/1',positionRef='biolens-structure-position-ref/1',residueRef='biolens-structure-residue-ref/1';
export async function encodeStructureObservation(observation){
 observation=JSON.parse(JSON.stringify(observation));
 const residues=observation.queryContext.residues||[],positions=observation.mapping.coordinates?.positions||[];
 const byResidue=new Map(residues.map(item=>[item.index,item])),byPosition=new Map(positions.map(item=>[item.targetIndex,item]));
 const mapped=observation.mapping.mapped.map(item=>{
  const output={...item},residue=byResidue.get(item.index),keys=residueKeys.filter(key=>Object.hasOwn(item,key));
  if(residue&&keys.every(key=>canonicalInput(item[key])===canonicalInput(residue[key]))){for(const key of keys)delete output[key];output.residueRef={schema:residueRef,index:item.index,keys};}
  if(item.coordinates&&canonicalInput(byPosition.get(item.coordinates.targetIndex))===canonicalInput(item.coordinates))output.coordinates={schema:positionRef,targetIndex:item.coordinates.targetIndex};
  return output;
 });
 const result={...observation,schema:'biolens-structure-correspondence/2',encoding:'typed-residue-position-snapshots/1',mappingSha256:await inputHash(observation.mapping),queryContextSha256:await inputHash(observation.queryContext),snapshots:{residues,positions},mapping:{...observation.mapping,mapped,coordinates:{...observation.mapping.coordinates,positions:{schema:positionList}}},queryContext:{...observation.queryContext,residues:{schema:residueList}}};
 assertArchiveBounds(result);return structuredClone(result);
}
function decodePlan(record){
 assertArchiveBounds(record);
 if(record?.schema!=='biolens-structure-correspondence/2'||record.encoding!=='typed-residue-position-snapshots/1'||!/^[a-f0-9]{64}$/.test(record.mappingSha256||'')||!/^[a-f0-9]{64}$/.test(record.queryContextSha256||'')||!Array.isArray(record.snapshots?.residues)||!Array.isArray(record.snapshots?.positions)||record.snapshots.residues.length>33334||record.snapshots.positions.length>100000||!Array.isArray(record.mapping?.mapped)||record.mapping.mapped.length>33334||canonicalInput(record.queryContext?.residues)!==canonicalInput({schema:residueList})||canonicalInput(record.mapping?.coordinates?.positions)!==canonicalInput({schema:positionList}))throw Error('Malformed typed structure observation.');
 const residues=new Map(),positions=new Map();for(const item of record.snapshots.residues){if(!Number.isSafeInteger(item?.index)||item.index<1||residues.has(item.index))throw Error('Invalid or duplicate query residue identity.');residues.set(item.index,item);}for(const item of record.snapshots.positions){if(!Number.isSafeInteger(item?.targetIndex)||item.targetIndex<1||positions.has(item.targetIndex))throw Error('Invalid or duplicate target position identity.');positions.set(item.targetIndex,item);}
 const patches=new Map();
 const contextPatch={...record.queryContext,residues:record.snapshots.residues};patches.set(record.queryContext,contextPatch);
 patches.set(record.mapping.coordinates,{...record.mapping.coordinates,positions:record.snapshots.positions});
 for(const item of record.mapping.mapped){
  if(!item||typeof item!=='object'||Array.isArray(item)||!Number.isSafeInteger(item.residueRef?.index??item.index)||(item.residueRef?.index??item.index)<1||(item.residueRef?.index??item.index)>33334||item.targetIndex!=null&&(!Number.isSafeInteger(item.targetIndex)||item.targetIndex<1||item.targetIndex>100000))throw Error('Invalid mapped residue identity.');
  const output={...item};
  if(item.residueRef!==undefined){const ref=item.residueRef,residue=residues.get(ref?.index);if(!ref||ref.schema!==residueRef||Object.keys(ref).sort().join(',')!=='index,keys,schema'||!residue||!Array.isArray(ref.keys)||!ref.keys.includes('index')||new Set(ref.keys).size!==ref.keys.length||ref.keys.some(key=>!residueKeys.includes(key)||Object.hasOwn(item,key)||!Object.hasOwn(residue,key)))throw Error('Invalid typed residue reference.');delete output.residueRef;for(const key of ref.keys)output[key]=residue[key];}
  if(item.coordinates?.schema===positionRef){if(Object.keys(item.coordinates).sort().join(',')!=='schema,targetIndex'||!positions.has(item.coordinates.targetIndex))throw Error('Invalid typed coordinate position reference.');output.coordinates=positions.get(item.coordinates.targetIndex);}
  patches.set(item,output);
 }
 return patches;
}
/** Logical expansion budget checked before cloning any reconstructed scientific data. */
export function preflightStructureObservation(record){
 if(record?.schema==='biolens-structure-correspondence/1'){assertArchiveBounds(record);return {legacy:true};}
 const patches=decodePlan(record);let nodes=0,bytes=0;
 function visit(item,depth){
  if(++nodes>4_000_000||depth>48)throw Error('Expanded structure observation exceeds object budget.');const value=patches.get(item)||item;
  if(value&&typeof value==='object'){bytes+=2;let count=0;for(const [key,child] of Object.entries(value)){if(value===record&&['snapshots','encoding'].includes(key))continue;if(count++)bytes++;if(!Array.isArray(value))bytes+=new TextEncoder().encode(JSON.stringify(key)).length+1;visit(child,depth+1);}}
  else bytes+=new TextEncoder().encode(JSON.stringify(value)).length;
  if(bytes>32_000_000)throw Error('Expanded structure observation exceeds 32 MB UTF8 budget.');
 }
 visit(record,0);return {nodes,bytes,patches};
}
export function decodeStructureObservation(record){
 if(record?.schema==='biolens-structure-correspondence/1'){assertArchiveBounds(record);return record;}
 const {patches}=preflightStructureObservation(record);
 function copy(value){const current=patches.get(value)||value;if(!current||typeof current!=='object')return current;return Array.isArray(current)?current.map(copy):Object.fromEntries(Object.entries(current).filter(([key])=>current!==record||key!=='snapshots').map(([key,item])=>[key,copy(item)]));}
 const result=copy(record);delete result.snapshots;result.encoding='resolved-typed-residue-position-snapshots/1';assertArchiveBounds(result);return result;
}
export async function verifyStructureObservation(record){
 if(record?.schema==='biolens-structure-correspondence/1'){assertArchiveBounds(record);return record;}
 const decoded=decodeStructureObservation(record);if(await inputHash(decoded.mapping)!==record.mappingSha256||await inputHash(decoded.queryContext)!==record.queryContextSha256)throw Error('Stored structure correspondence mapping/context checksum mismatch.');return decoded;
}
