import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import {prepareAnalysisDraft} from '../../shared/automatic-analysis.js';
import {prepareEditorAnalysisDraft} from './editor-analysis-reuse-experiment/editor-analysis-snapshot.js';
import {reviseSequence} from '../../shared/coordinate-model.js';

if(process.argv[2]==='--child'){
  const [kind,position,mode]=process.argv.slice(3),start=Number(position);
  const sequence='ACGT'.repeat(25000),state={sequence,reference:sequence,genome:'hg38',chrom:'chr1',start:1000};
  const earlier={start:100,end:101,sequence:'N'};
  const previous=mode==='queued'?{sequence:sequence.slice(0,100)+'N'+sequence.slice(101),sequenceRevision:reviseSequence(state,earlier,'prior')}:null;
  const base=previous?.sequence??sequence,edit={start,end:start+1,sequence:'N'},canonical={expected:base,next:base.slice(0,start)+'N'+base.slice(start+1)};
  const fn=kind==='original'?()=>prepareAnalysisDraft(state,previous,edit,'candidate'):()=>prepareEditorAnalysisDraft(state,previous,edit,'candidate',canonical);
  const sink=createHash('sha256');
  function sample(){const begin=performance.now(),result=fn(),elapsed=performance.now()-begin;sink.update(result.sequence);sink.update(JSON.stringify(result.sequenceRevision));return elapsed;}
  const coldMs=sample(),samples=[];for(let i=0;i<1000;i++)samples.push(sample());
  samples.sort((a,b)=>a-b);
  console.log(JSON.stringify({kind,start,mode,coldMs,steadyCount:1000,steadyTotalMs:samples.reduce((a,b)=>a+b,0),steadyMedianMs:samples[499],steadyP95Ms:samples[949],consumedSHA256:sink.digest('hex')}));
}else{
  const reports=[];
  for(const mode of ['initial','queued'])for(const start of [0,50000,99999])for(const kind of ['original','reuse']){
    const child=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--child',kind,String(start),mode],{encoding:'utf8'});
    if(child.status!==0)throw Error(child.stderr||'Child failed');reports.push(JSON.parse(child.stdout));
  }
  for(let i=0;i<reports.length;i+=2)if(reports[i].consumedSHA256!==reports[i+1].consumedSHA256)throw Error('Consumed outputs disagree');
  console.log(JSON.stringify({scope:'Isolated Node processes; function-only timing, SHA256 consumption outside timed span every call. One first call and 1000 steady calls each. Not browser/native acceptance or a latency guarantee.',node:process.version,reports},null,2));
}
