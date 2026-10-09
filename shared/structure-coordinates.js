export const STRUCTURE_COORDINATE_SCHEMA='biolens-structure-coordinates/1';
/** Link declared polymer positions only after exact sequence validation. Author
 * numbering is retained as identity, never interpreted as UniProt numbering. */
export function structureCoordinateAvailability(record) {
  const coordinateMap=record?.coordinateMap;
  if(!coordinateMap)return {status:'unretrieved',positions:[],chains:[],reason:'Structure coordinates have not been retrieved.'};
  if(coordinateMap.schema!==STRUCTURE_COORDINATE_SCHEMA||!Array.isArray(coordinateMap.chains))return {status:'unresolved',positions:[],chains:[],reason:'Unsupported coordinate map schema.'};
  const target=record.uniprotSequence,start=record.uniprotStart,end=record.uniprotEnd;
  const validBounds=typeof target==='string'&&Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=1&&end>=start&&end<=target.length;
  const positions=new Map(),chains=[];
  for(const chain of coordinateMap.chains){
    const full=typeof target==='string'&&target.length>0&&chain.sequence===target;
    const fragment=validBounds&&chain.sequence===target.slice(start-1,end);
    const valid=chain.sequenceComplete===true&&!chain.sequenceAmbiguous&&typeof chain.sequence==='string'&&!chain.sequence.includes('X')&&Array.isArray(chain.polymerSequence)&&(full||fragment);
    chains.push({labelAsymId:chain.labelAsymId,authAsymIds:chain.authAsymIds,status:valid?'sequence-validated':'unresolved',basis:valid?(full?'exact full target sequence':'exact reported fragment sequence'):'Polymer sequence does not establish unambiguous target correspondence.'});
    if(!valid)continue;
    const residues=new Map();for(const residue of chain.residues||[]){const list=residues.get(residue.labelSeqId)||[];list.push(residue);residues.set(residue.labelSeqId,list);}
    for(const position of chain.polymerSequence){
      const targetIndex=(full?0:start-1)+position.labelSeqId;
      const records=residues.get(position.labelSeqId)||[];
      // A differing atom monomer cannot silently inherit the scheme's identity.
      const atoms=records.filter(residue=>residue.oneLetter===position.oneLetter).flatMap(residue=>residue.atoms||[]);
      const available=atoms.filter(atom=>atom.coordinateAvailable);
      const detail={labelAsymId:chain.labelAsymId,labelSeqId:position.labelSeqId,authAsymIds:chain.authAsymIds,authSeqId:position.authSeqId,insertionCode:position.insertionCode,status:available.length?'available':'missing',models:[...new Set(available.map(atom=>atom.model))],alternateLocations:[...new Set(available.map(atom=>atom.altId))],atomIdentities:records.map(residue=>({authAsymId:residue.authAsymId,authSeqId:residue.authSeqId,insertionCode:residue.insertionCode,monomer:residue.monomer}))};
      const entry=positions.get(targetIndex)||{targetIndex,status:'missing',chains:[]};entry.chains.push(detail);if(available.length)entry.status='available';positions.set(targetIndex,entry);
    }
  }
  return {status:positions.size?'sequence-validated':'unresolved',positions:[...positions.values()].sort((a,b)=>a.targetIndex-b.targetIndex),chains,provenance:coordinateMap.provenance,reason:'Availability means at least one finite, occupied atom in any retained model/alternate location after exact polymer-sequence validation; it does not imply a complete residue or experimental evidence.'};
}
const amino={ALA:'A',ARG:'R',ASN:'N',ASP:'D',CYS:'C',GLN:'Q',GLU:'E',GLY:'G',HIS:'H',ILE:'I',LEU:'L',LYS:'K',MET:'M',PHE:'F',PRO:'P',SER:'S',THR:'T',TRP:'W',TYR:'Y',VAL:'V',SEC:'U',PYL:'O'};
const absent=value=>value===undefined||value==='.'||value==='?';
const string=value=>absent(value)?null:value;
const number=value=>absent(value)?null:/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)&&Number.isFinite(Number(value))?Number(value):null;
const integer=value=>{const parsed=number(value);return Number.isSafeInteger(parsed)?parsed:null;};

// CIF1 tokenizer: quoted strings, column-one semicolon fields and comments.
// Retaining quotedness prevents a quoted "loop_" value becoming syntax.
function* tokens(text,maxTokens) {
  let i=0,count=0;
  while(i<text.length){
    if(/\s/.test(text[i])){i++;continue;}
    if(text[i]==='#'){while(i<text.length&&text[i]!=='\n')i++;continue;}
    const start=i;let value,quoted=false;
    if(text[i]===';'&&(i===0||text[i-1]==='\n')){
      quoted=true;i++;const content=i;
      while(i<text.length&&!(text[i]===';'&&text[i-1]==='\n'))i++;
      if(i===text.length)throw new Error('Unterminated mmCIF semicolon text field.');
      value=text.slice(content,i).replace(/\r?\n$/,'');i++;
    }else if(text[i]==='"'||text[i]==="'"){
      quoted=true;const quote=text[i++],content=i;
      while(i<text.length&&!(text[i]===quote&&(i+1===text.length||/\s/.test(text[i+1]))))i++;
      if(i===text.length)throw new Error('Unterminated mmCIF quoted value.');
      value=text.slice(content,i++);
    }else{while(i<text.length&&!/\s/.test(text[i]))i++;value=text.slice(start,i);}
    if(++count>maxTokens)throw new Error('mmCIF token limit exceeded.');
    yield {value,quoted};
  }
}

/** Extract exactly declared polymer numbering and coordinates. Never map a label
 * sequence number to UniProt by adding an accession fragment offset. */
export function parseStructureCoordinates(text,{maxBytes=8_000_000,maxAtoms=100_000,maxPolymerPositions=50_000,maxTokens=2_000_000}={}) {
  if(typeof text!=='string'||new TextEncoder().encode(text).length>maxBytes)throw new Error('Structure file exceeds the supported byte limit.');
  const iterator=tokens(text,maxTokens);let current=iterator.next(),blocks=0;
  const next=()=>{const value=current.value;current=iterator.next();return value;};
  const categories=new Map(),supported=new Set(['_atom_site','_pdbx_poly_seq_scheme','_entity_poly_seq','_struct_asym']);
  const store=(tags,values)=>{
    const category=tags[0].split('.')[0].toLowerCase();if(!supported.has(category))return;
    if(tags.some(tag=>tag.split('.')[0].toLowerCase()!==category))throw new Error('Mixed mmCIF loop categories are unsupported.');
    const rows=categories.get(category)||[];
    const limit=category==='_atom_site'?maxAtoms:maxPolymerPositions;
    if(rows.length>=limit)throw new Error(`mmCIF ${category} record limit exceeded.`);
    rows.push(Object.fromEntries(tags.map((tag,index)=>[tag.split('.')[1].toLowerCase(),values[index]])));categories.set(category,rows);
  };
  const boundary=token=>!token.quoted&&(token.value.startsWith('_')||/^(loop_|stop_|data_|save_|global_)/i.test(token.value));
  while(!current.done){
    const token=next();if(token.quoted)throw new Error('Unexpected standalone mmCIF value.');
    if(/^data_/i.test(token.value)){if(++blocks>1)throw new Error('Multiple mmCIF data blocks require explicit selection.');continue;}
    if(token.value.toLowerCase()==='loop_'){
      const tags=[];while(!current.done&&!current.value.quoted&&current.value.value.startsWith('_'))tags.push(next().value);
      if(!tags.length)throw new Error('mmCIF loop has no column declarations.');
      let values=[];
      while(!current.done&&!boundary(current.value)){values.push(next().value);if(values.length===tags.length){store(tags,values);values=[];}}
      if(values.length)throw new Error('Incomplete mmCIF loop row.');
      if(!current.done&&current.value.value.toLowerCase()==='stop_')next();
    }else if(token.value.startsWith('_')){
      if(current.done||boundary(current.value))throw new Error('Missing mmCIF item value.');
      const value=next().value,category=token.value.split('.')[0].toLowerCase();
      if(supported.has(category)){let rows=categories.get(category);if(!rows){rows=[{}];categories.set(category,rows);}rows[0][token.value.split('.')[1].toLowerCase()]=value;}
    }else throw new Error('Unsupported mmCIF syntax.');
  }
  if(!blocks)throw new Error('mmCIF data block is missing.');
  const chains=new Map(),warnings=[];
  const chainFor=(id,entityId=null)=>{if(!id)return null;if(!chains.has(id)){if(chains.size>=512)throw new Error('Structure chain limit exceeded.');chains.set(id,{labelAsymId:id,authAsymIds:[],entityId,polymerSequence:[],residues:[],missingLabelSeqIds:[],sequenceSource:'unavailable'});}const chain=chains.get(id);if(entityId&&chain.entityId&&chain.entityId!==entityId)throw new Error('Conflicting chain entity identities.');chain.entityId ||= entityId;return chain;};
  for(const row of categories.get('_struct_asym')||[])chainFor(string(row.id),string(row.entity_id));
  for(const row of categories.get('_pdbx_poly_seq_scheme')||[]){
    const chain=chainFor(string(row.asym_id),string(row.entity_id)),labelSeqId=integer(row.seq_id);
    if(!chain||labelSeqId===null||labelSeqId<1)throw new Error('Invalid polymer sequence scheme identity.');
    const authAsymId=string(row.pdb_strand_id);if(authAsymId&&!chain.authAsymIds.includes(authAsymId))chain.authAsymIds.push(authAsymId);
    chain.sequenceSource='pdbx_poly_seq_scheme';
    chain.polymerSequence.push({labelSeqId,monomer:string(row.mon_id),oneLetter:amino[row.mon_id]||'X',authSeqId:string(row.auth_seq_num),pdbSeqId:string(row.pdb_seq_num),insertionCode:string(row.pdb_ins_code),authAsymId});
  }
  const residueMaps=new Map();let atomCount=0,unassignedAtoms=0;
  for(const row of categories.get('_atom_site')||[]){
    atomCount++;const chain=chainFor(string(row.label_asym_id),string(row.label_entity_id)),labelSeqId=integer(row.label_seq_id);
    if(!chain||labelSeqId===null||labelSeqId<1){unassignedAtoms++;continue;}
    const authAsymId=string(row.auth_asym_id),authSeqId=string(row.auth_seq_id),insertionCode=string(row.pdbx_pdb_ins_code),monomer=string(row.label_comp_id);
    if(authAsymId&&!chain.authAsymIds.includes(authAsymId))chain.authAsymIds.push(authAsymId);
    const key=JSON.stringify([chain.labelAsymId,labelSeqId,authAsymId,authSeqId,insertionCode,monomer]);
    if(!residueMaps.has(key)){const residue={labelSeqId,authAsymId,authSeqId,insertionCode,monomer,oneLetter:amino[monomer]||'X',models:[],atoms:[]};residueMaps.set(key,residue);chain.residues.push(residue);}
    const residue=residueMaps.get(key),model=integer(row.pdbx_pdb_model_num),x=number(row.cartn_x),y=number(row.cartn_y),z=number(row.cartn_z),occupancy=number(row.occupancy);
    if(!residue.models.includes(model))residue.models.push(model);
    if(occupancy!==null&&(occupancy<0||occupancy>1))throw new Error('Invalid atom occupancy.');
    residue.atoms.push({id:string(row.id),name:string(row.label_atom_id),authName:string(row.auth_atom_id),element:string(row.type_symbol),group:string(row.group_pdb),x,y,z,model,altId:string(row.label_alt_id),occupancy,bFactor:number(row.b_iso_or_equiv),coordinateAvailable:x!==null&&y!==null&&z!==null&&occupancy!==0});
  }
  const entitySequences=new Map();let polymerPositions=0;
  for(const row of categories.get('_entity_poly_seq')||[]){const sequence=entitySequences.get(row.entity_id)||[];sequence.push({labelSeqId:integer(row.num),monomer:string(row.mon_id),oneLetter:amino[row.mon_id]||'X',authSeqId:null,insertionCode:null});entitySequences.set(row.entity_id,sequence);}
  for(const chain of chains.values()){
    if(!chain.polymerSequence.length&&chain.entityId){chain.polymerSequence=(entitySequences.get(chain.entityId)||[]).map(position=>({...position}));if(chain.polymerSequence.length)chain.sequenceSource='entity_poly_seq+struct_asym';}
    polymerPositions+=chain.polymerSequence.length;if(polymerPositions>maxPolymerPositions)throw new Error('Structure polymer position limit exceeded.');
    if(chain.polymerSequence.some(position=>position.labelSeqId===null||position.labelSeqId<1))throw new Error('Invalid polymer sequence position.');
    chain.polymerSequence.sort((a,b)=>a.labelSeqId-b.labelSeqId);chain.residues.sort((a,b)=>a.labelSeqId-b.labelSeqId);
    const labels=new Set(chain.polymerSequence.map(position=>position.labelSeqId));
    chain.sequenceAmbiguous=labels.size!==chain.polymerSequence.length;
    chain.sequenceComplete=chain.polymerSequence.length>0&&!chain.sequenceAmbiguous&&chain.polymerSequence.every((position,index)=>position.labelSeqId===index+1);
    chain.sequence=chain.polymerSequence.map(position=>position.oneLetter).join('');
    const available=new Set(chain.residues.filter(residue=>residue.atoms.some(atom=>atom.coordinateAvailable)).map(residue=>residue.labelSeqId));
    chain.missingLabelSeqIds=[...labels].filter(label=>!available.has(label));
    const byModel=new Map();for(const residue of chain.residues)for(const atom of residue.atoms){if(!byModel.has(atom.model))byModel.set(atom.model,new Set());if(atom.coordinateAvailable)byModel.get(atom.model).add(residue.labelSeqId);}
    chain.availabilityByModel=[...byModel].map(([model,labels])=>({model,availableLabelSeqIds:[...labels]}));
    if(!chain.polymerSequence.length)warnings.push(`Chain ${chain.labelAsymId}: full polymer sequence unavailable; absent residue positions cannot be inferred from atom numbering.`);
    if(chain.sequenceAmbiguous)warnings.push(`Chain ${chain.labelAsymId}: microheterogeneous/duplicate sequence positions require explicit interpretation.`);
  }
  return {schema:STRUCTURE_COORDINATE_SCHEMA,format:'PDBx/mmCIF',sequenceMapping:'unvalidated',chains:[...chains.values()],atomCount,unassignedAtoms,warnings,availabilityPolicy:'Coordinate presence requires finite xyz and nonzero occupancy; all models and alternate locations retained. No UniProt residue numbering is inferred.'};
}
