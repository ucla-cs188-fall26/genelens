/** Allele-aware preparation for the exploratory population likelihood tool.
 * Panels declare ALT frequencies; no strand flips, sample selection or admixture
 * model is inferred from viewport DNA. */
export function validateAncestryPanel(panel) {
  if(!panel||panel.schema!=='biolens-ancestry-panel/1'||!['id','version','assembly','source','markerPolicy'].every(key=>typeof panel[key]==='string'&&panel[key].trim()))throw new Error('Panel requires schema biolens-ancestry-panel/1, id, version, assembly, source and markerPolicy.');
  if(!Array.isArray(panel.markers)||!panel.markers.length||panel.markers.length>2000)throw new Error('Panel requires 1–2000 declared markers.');
  if(!Array.isArray(panel.populations)||panel.populations.length<2||panel.populations.length>20)throw new Error('Panel requires 2–20 named populations.');
  const ids=new Set(),positions=new Set();
  for(const marker of panel.markers){
    if(typeof marker.id!=='string'||!marker.id||ids.has(marker.id)||typeof marker.chrom!=='string'||!marker.chrom||!Number.isSafeInteger(marker.start)||marker.start<0||! /^[ACGT]$/.test(marker.reference)||! /^[ACGT]$/.test(marker.alternate)||marker.reference===marker.alternate)throw new Error('Markers require unique IDs, contig, zero-based start and distinct literal REF/ALT bases.');
    const position=JSON.stringify([marker.chrom,marker.start]);if(positions.has(position))throw new Error('Panel marker positions must be unique.');ids.add(marker.id);positions.add(position);
  }
  const names=new Set();
  for(const population of panel.populations){
    if(typeof population.name!=='string'||!population.name.trim()||names.has(population.name))throw new Error('Population names must be nonempty and unique.');names.add(population.name);
    for(const id of ids){const frequency=population.frequencies?.[id];if(!Number.isFinite(frequency)||frequency<0||frequency>1)throw new Error('Every population requires an ALT frequency between 0 and 1 for every declared marker.');}
  }
  return panel;
}

export function prepareAncestryInput(records,panel,sample) {
  validateAncestryPanel(panel);
  const excluded=[],selected=(records||[]).filter(record=>record.genotype?.sample===sample);
  const refuse=reason=>({status:'unresolved',reason,input:null,excluded,matched:[]});
  if(!sample)return refuse('Choose an imported sample explicitly.');
  if(!selected.length)return refuse('Selected sample has no enabled imported genotypes.');
  const index=new Map(panel.markers.map(marker=>[JSON.stringify([marker.chrom,marker.start]),marker])),matches=new Map(),conflicts=new Set();
  for(const record of selected){
    const reject=reason=>excluded.push({id:record.id,sourceVersion:record.sourceVersion,reason});
    if(record.genome!==panel.assembly){reject('Assembly differs from declared panel.');continue;}
    const marker=index.get(JSON.stringify([record.chrom,record.start]));if(!marker){reject('Outside declared panel markers.');continue;}
    if(record.reference!==marker.reference||record.alternates?.length!==1||record.alternates[0]!==marker.alternate){reject('Literal REF/ALT orientation differs from panel.');continue;}
    if(record.filter!=='PASS'){reject('Only VCF PASS records are eligible; unassessed and failed filters require review.');continue;}
    if(record.referenceMatch===false){reject('Reference baseline mismatch.');continue;}
    const alleles=record.genotype.alleles;if(!Array.isArray(alleles)||alleles.length!==2||!alleles.every(allele=>allele===0||allele===1)){reject('Requires a complete diploid biallelic genotype.');continue;}
    if(typeof record.sourceVersion!=='string'||!record.sourceVersion){reject('Missing immutable genotype source version.');continue;}
    const next={id:marker.id,dosage:alleles[0]+alleles[1],genome:record.genome,chrom:record.chrom,start:record.start,reference:record.reference,alternate:record.alternates[0],sourceVersion:record.sourceVersion,sourceTrack:record.sourceTrack??null,referenceCheck:record.referenceCheck?.status||'unevaluated'};
    if(matches.has(marker.id)&&matches.get(marker.id).dosage!==next.dosage){conflicts.add(marker.id);reject('Conflicting imported genotype at this panel marker.');}else if(!matches.has(marker.id))matches.set(marker.id,next);
  }
  for(const id of conflicts)matches.delete(id);
  const matched=[...matches.values()];if(!matched.length)return refuse('No eligible allele-aligned panel markers were recognized.');
  const variants=matched.map(({id,dosage})=>({id,dosage})),populations=panel.populations.map(population=>({name:population.name,frequencies:Object.fromEntries(variants.map(({id})=>[id,population.frequencies[id]]))}));
  return {status:'prepared',matched,excluded,input:{variants,populations,provenance:{schema:'biolens-ancestry-preparation/1',sample,panel:{id:panel.id,version:panel.version,assembly:panel.assembly,source:panel.source,markerPolicy:panel.markerPolicy},markers:matched,qc:{sampleRecords:selected.length,matchedMarkers:matched.length,panelMarkers:panel.markers.length,excludedRecords:excluded.length,conflictingMarkers:[...conflicts]},interpretation:'Exploratory independent-marker population likelihood; not ancestry percentages or admixture. Panel representativeness, pruning and frequency estimates are supplied scientific assumptions.'}}};
}
