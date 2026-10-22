import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

// Pure deterministic authoring bundle; importing never writes or contacts a service.
const row=(chrom,type,start,end,strand,phase,attributes)=>[chrom,'SIMULATED',type,start,end,'.',strand,phase,attributes].join('\t');
function gff(chrom,strand){
  const ranges=strand==='+'?[[1,4,0],[9,13,2]]:[[1,5,2],[10,13,0]];
  const lines=['##gff-version 3',`##sequence-region ${chrom} 1 173`,row(chrom,'gene',1,13,strand,'.','ID=g;Name=SIMULATED_gene'),row(chrom,'mRNA',1,13,strand,'.','ID=t1;Parent=g;transl_table=1;Name=SIMULATED_t1')];
  for(const [start,end,phase]of ranges)lines.push(row(chrom,'exon',start,end,strand,'.','Parent=t1'),row(chrom,'CDS',start,end,strand,phase,'Parent=t1'));
  if(strand==='+')lines.push(row(chrom,'mRNA',1,13,'+','.','ID=t2;Parent=g;transl_table=1;Name=SIMULATED_t2'),row(chrom,'exon',1,3,'+','.','Parent=t2'),row(chrom,'exon',11,13,'+','.','Parent=t2'),row(chrom,'CDS',1,3,'+',0,'Parent=t2'),row(chrom,'CDS',11,13,'+',0,'Parent=t2'));
  return lines.join('\n')+'\n';
}
export function generatePilotFixtures(){
  const sequences={PILOT_A:'ATGGAAAACTTAA'+'ACGT'.repeat(40),PILOT_B:'TTAAGAAAACCAT'+'TGCA'.repeat(40)};
  const files=Object.entries(sequences).flatMap(([id,sequence])=>[
    {name:`${id}.fasta`,format:'fasta',content:`>${id} SIMULATED synthetic teaching construct; not measured biological evidence\n${sequence}\n`},
    {name:`${id}.gff3`,format:'gff3',content:gff(id,id==='PILOT_A'?'+':'-')}
  ]).map(file=>({...file,bytes:Buffer.byteLength(file.content,'utf8'),sha256:createHash('sha256').update(file.content,'utf8').digest('hex')}));
  return {schema:'biolens-human-pilot-synthetic-fixtures/1',status:'ENGINEERING PREPARATION ONLY; NOT A HUMAN PILOT RESULT',source:'SIMULATED',assembly:'custom',coordinateConventions:{fasta:'sequence-local',gff3:'1-based-inclusive',working:'0-based-half-open',phaseOrder:'ascending-source-coordinate; reverse traversal for minus transcript'},files,
    // Independently specified answer key, not calculated from a producer result.
    expected:{
      PILOT_A:{length:173,strand:'+',transcripts:{t1:{cds:'ATGGCTTAA',protein:'MA*',secondResidueSources:[3,8,9],phases:[0,2]},t2:{cds:'ATGTAA',protein:'M*',phases:[0,0]}},edit:{displayedBase:3,start:2,end:3,strand:'+',before:'G',replacement:'A',sequence:'ATAGAAAACTTAA'+'ACGT'.repeat(40),transcripts:{t1:{cds:'ATAGCTTAA',protein:'IA*'},t2:{cds:'ATATAA',protein:'I*'}},change:{residue:1,before:'ATG',after:'ATA',beforeAminoAcid:'M',afterAminoAcid:'I',type:'amino-acid-changing'}},interval:{start:64,end:85,strand:'+',display:'65–85'}},
      PILOT_B:{length:173,strand:'-',transcripts:{t1:{cds:'ATGGCTTAA',protein:'MA*',secondResidueSources:[9,4,3],phases:[2,0]}}}
    },limitations:['No measured sample or signal tracks are supplied.','No reference browsing fixture, completed run, save interruption or installed workspace is supplied.','Import and both-layout preflight on a frozen build remain required.','Annotation-based teaching expectations do not establish biological activity, phenotype or experimental validity.','Keep the engineering answer key private from scored participants; recruitment, consent and human results remain external.']};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)process.stdout.write(JSON.stringify(generatePilotFixtures(),null,2)+'\n');
