import data from '../../shared/genetic-code-data.js';
import {IUPAC_COMPLEMENT} from '../../shared/coordinate-model.js';

const codons=[];
for(const a of 'TCAG')for(const b of 'TCAG')for(const c of 'TCAG')codons.push(a+b+c);
export const GENETIC_CODES=data.tables.map(table=>({...table,contextDependent:codons.filter((_,index)=>table.starts[index]==='*'&&table.aminoAcids[index]!=='*')}));
const tables=new Map(GENETIC_CODES.map(table=>[table.id,{...table,translation:Object.fromEntries(codons.map((codon,index)=>[codon,table.aminoAcids[index]])),initiators:codons.filter((_,index)=>table.starts[index]==='M')} ]));
export function translateCodon(codon,geneticCode=1) {
  const table=tables.get(Number(geneticCode));
  if(!table)return 'X';
  // A dual-use stop requires organism/CDS context, not just three letters.
  if(table.contextDependent.includes(codon))return 'X';
  return table.translation[codon]||'X';
}
export function resolveGeneticCode(metadata={},chosen=1) {
  const raw=metadata.geneticCode??metadata.transl_table;
  const declared=metadata.validated===true&&raw!=null?Number(raw):null;
  const value=declared??Number(chosen);
  return {geneticCode:value,source:declared==null?'explicit chosen default':'validated source metadata',supported:tables.has(value),version:data.version};
}

export function enumerateOrfs(sequence,{minLength=30,cap=500,geneticCode=1,circular=false,strands=['+','-'],frames=[1,2,3],startPolicy='ATG',partialPolicy='include'}={}) {
  if(typeof sequence!=='string'||sequence.length>100000||/[^ACGTRYSWKMBDHVN]/i.test(sequence))throw new Error('ORF discovery requires at most 100,000 IUPAC DNA bases.');
  sequence=sequence.toUpperCase();
  if(!Number.isInteger(minLength)||minLength<3||minLength>100000||!Number.isInteger(cap)||cap<1||cap>1000)throw new Error('ORF limits require 3â€“100,000 bases and at most 1,000 returned candidates.');
  if(!Array.isArray(strands)||!strands.length||strands.some(strand=>!['+','-'].includes(strand))||!Array.isArray(frames)||!frames.length||frames.some(frame=>![1,2,3].includes(frame)))throw new Error('Choose explicit strands and reading frames 1â€“3.');
  if(!['ATG','table'].includes(startPolicy)||!['include','complete-only'].includes(partialPolicy)||typeof circular!=='boolean')throw new Error('Invalid ORF start, partial, or circularity policy.');
  const table=tables.get(Number(geneticCode));
  if(!table)return {status:'unsupported',reason:'Genetic code is not in the pinned NCBI release.',candidates:[]};
  if(table.contextDependent.length)return {status:'unresolved',reason:`Code ${table.id} contains context-dependent stop/sense codons (${table.contextDependent.join(', ')}); sequence-only ORF enumeration cannot resolve termination.`,candidates:[],geneticCode:table.id};
  const candidates=[];let total=0,ambiguousCodons=0;
  const n=sequence.length,startsAllowed=new Set(startPolicy==='ATG'?['ATG']:table.initiators);
  for(const strand of new Set(strands)) {
    const oriented=strand==='+'?sequence:[...sequence].reverse().map(base=>IUPAC_COMPLEMENT[base]).join('');
    const text=circular?oriented+oriented+oriented.slice(0,2):oriented;
    function emit(start,end,stop,uncertainEnd=false,limitEnd=false) {
      if(end-start<minLength||(!stop&&partialPolicy==='complete-only'))return;
      total++;if(candidates.length>=cap)return;
      const length=end-start,wrapped=end>n;
      const pieces=wrapped?[{start,end:n},{start:0,end:end-n}]:[{start,end}];
      const segments=pieces.filter(piece=>piece.end>piece.start).map(piece=>strand==='+'?piece:{start:n-piece.end,end:n-piece.start});
      const cds=text.slice(start,end),protein=[];
      for(let j=0;j+3<=cds.length;j+=3)protein.push(j===0?'M':translateCodon(cds.slice(j,j+3),table.id));
      candidates.push({id:`orf:${strand}:${start}`,start:Math.min(...segments.map(segment=>segment.start)),end:Math.max(...segments.map(segment=>segment.end)),segments,strand,frame:start%3+1,length,wrapsOrigin:wrapped,partial:!stop,uncertainEnd,circuitLimit:limitEnd,protein:protein.join(''),geneticCode:table.id});
    }
    for(const frame of new Set(frames)) {
      let starts=[];
      const limit=circular?2*n: n;
      let i=frame-1;
      for(;i+3<=text.length&&i<limit;i+=3){
        // A circular candidate is bounded to one circuit, never repeated DNA.
        while(starts.length&&i+3-starts[0]>n){const start=starts.shift();emit(start,i,false,false,true);}
        const codon=text.slice(i,i+3),uncertain=/[^ACGT]/.test(codon),stop=translateCodon(codon,table.id)==='*';
        if(uncertain)ambiguousCodons++;
        if(i<n&&startsAllowed.has(codon))starts.push(i);
        if(stop||uncertain){for(const start of starts)emit(start,uncertain?i:i+3,stop,uncertain);starts=[];}
      }
      for(const start of starts)emit(start,Math.min(i,start+Math.floor(n/3)*3),false,false,circular);
    }
  }
  return {status:'ready',candidates,total,capped:total>cap,geneticCode:table.id,geneticCodeName:table.name,geneticCodeVersion:data.version,source:data.source,startPolicy:startPolicy==='ATG'?'ATG only':`NCBI annotated initiators: ${table.initiators.join(', ')}`,stopPolicy:'Selected NCBI table termination codons; ambiguous triplets terminate an uncertain candidate',strands:[...new Set(strands)],frames:[...new Set(frames)],partialPolicy:partialPolicy==='include'?'Include initiated candidates truncated by sequence end, ambiguity, or one circular circuit; no invented upstream starts':'Only initiated candidates with an observed in-frame termination codon',circular,scope:'Entire supplied sequence; circular candidates span at most one circuit',ambiguousCodons};
}
