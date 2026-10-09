import {performance} from 'node:perf_hooks';
import {runAutomaticAnalysis,localExecutionKey,MOTIF_COLLECTIONS,motifParameters,compareMotifScans,scanMotifs} from '../../shared/automatic-analysis.js';
import {createMotifScanner} from '../../shared/motif-scanner.js';
import {reviseSequence} from '../../shared/coordinate-model.js';
const sequence='ACGT'.repeat(25000),collection=MOTIF_COLLECTIONS.find(x=>x.id==='jaspar-core-vertebrates-2026'),parameters=motifParameters({},collection);
const initial={sequence,reference:sequence,genome:'custom',chrom:'synthetic-benchmark',start:0},cache=new Map(),scanner=createMotifScanner(),measurements={key:[],clone:[],aggregate:[],scanner:[],comparison:[]};
let state=initial;const baseline=scanMotifs(sequence,parameters);scanner.scan(sequence,parameters);
const time=(name,fn)=>{const start=performance.now(),value=fn();measurements[name].push(performance.now()-start);return value;};
runAutomaticAnalysis({state,owner:'benchmark',domain:'project',settings:{motifs:true,collection:collection.id}},cache);
for(let i=0;i<60;i++){
 const edit={start:0,end:1,sequence:i%2?'A':'T'},revision=reviseSequence(state,edit,'edit'+i);state={...state,sequence:edit.sequence+state.sequence.slice(1),sequenceRevision:revision};
 const input={state,owner:'benchmark',domain:'project',settings:{motifs:true,collection:collection.id}};
 time('key',()=>localExecutionKey(input));time('clone',()=>structuredClone(input));time('aggregate',()=>runAutomaticAnalysis(input,cache));
 const scan=time('scanner',()=>scanner.scan(state.sequence,parameters));time('comparison',()=>compareMotifScans(baseline,scan,state));
}
const summary=values=>{const a=values.slice(10).sort((a,b)=>a-b);return {n:a.length,p50:a[Math.floor(a.length*.5)],p95:a[Math.ceil(a.length*.95)-1],max:a.at(-1)};};
console.log(JSON.stringify({node:process.version,platform:process.platform,scope:sequence.length,profiles:collection.motifs.length,warmup:10,metrics:Object.fromEntries(Object.entries(measurements).map(([key,value])=>[key,summary(value)]))},null,2));
