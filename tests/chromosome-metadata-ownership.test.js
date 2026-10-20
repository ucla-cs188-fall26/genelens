import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {matchingChromosomeMetadata,validChromosomeMetadata,ownsChromosomeDescriptor} from '../shared/chromosome-metadata.js';
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
function declaration(start,end,env){const at=app.indexOf(start),stop=end===null?app.indexOf('\n  }',at)+4:app.indexOf(end,at);assert.ok(at>=0&&stop>at);const body=app.slice(at,stop);if(end===null)assert.doesNotMatch(body,/createWorkspaceListController|useWorkspaceSavedRead/);return Function('env',`with(env){${body};return ${start.match(/function (\w+)/)[1]};}`)(env);}
test('reference metadata requires exact assembly while custom extent is local and all catalog records retained',()=>{
 const records=[{name:'chr1',size:100},{name:'chr1_alt',size:20},{name:'scaffold|other',size:10}],state={genome:'hg19',chrom:'chr1',start:1000,sequence:'ACGT'};
 assert.deepEqual(matchingChromosomeMetadata(state,records,'hg38'),[]);assert.equal(matchingChromosomeMetadata(state,records,'hg19'),records);assert.equal(matchingChromosomeMetadata(state,records,'hg19')[2],records[2]);assert.deepEqual(matchingChromosomeMetadata({...state,genome:'custom',chrom:'FASTA|local'},records,'hg38'),[{name:'FASTA|local',size:4}]);assert.deepEqual(matchingChromosomeMetadata({...state,genome:'custom',sequence:''},records,'hg38'),[]);
});
test('metadata rejects duplicate exact names and invalid sizes without silently truncating valid catalog',()=>{
 for(const records of [[{name:'chr1',size:1},{name:'chr1',size:2}],[{name:'chr1',size:1},{name:'chr1',size:1}],[{name:'chr1',size:0}],[{name:'',size:20}],[{name:'chr1',size:1.5}]])assert.equal(validChromosomeMetadata(records),false);
 assert.equal(validChromosomeMetadata([{name:'chr1',size:20},{name:'Chr1',size:20}]),true);assert.equal(validChromosomeMetadata([]),true);
});
test('descriptor membership and committed assembly token reject hg38→hg19→hg38 ABA even with cached same records',()=>{
 const record={name:'chr1',size:100},old={},next={};assert.equal(ownsChromosomeDescriptor(record,{assembly:'hg38',records:[record],token:old},'hg38',old),true);assert.equal(ownsChromosomeDescriptor(record,{assembly:'hg19',records:[record],token:next},'hg38',old),false);assert.equal(ownsChromosomeDescriptor(record,{assembly:'hg38',records:[record],token:next},'hg38',old),false);assert.equal(ownsChromosomeDescriptor({...record},{assembly:'hg38',records:[record],token:next},'hg38',next),false);
});
test('actual catalog open preserves alternate sequence and current failures but ignores retired owner errors',async()=>{
 for(const change of ['current','workspace','actor','navigation','history','history-ABA']){
  const sequence={name:'chr1_alt',size:100},token={},calls=[],env={ownsChromosomeDescriptor,state:{genome:'hg38'},chromosomeMetadataToken:token,chromosomeMetadataScope:{current:{assembly:'hg38',records:[sequence],token}},work:{id:'A'},user:{id:'u'},workRef:{current:{id:'A'}},statusIdentity:{current:{userId:'u'}},loadGeneration:{current:0},historyIndex:null,committedDraftAcceptance:{current:{historyIndex:null}},fail:message=>calls.push(message)};let reject;env.navigate=async destination=>{assert.deepEqual(destination,{chrom:'chr1_alt',start:0,end:100});env.loadGeneration.current+=7;return new Promise((_,no)=>{reject=no;});};
  env.sceneCardLifetime={};env.committedSceneCardLifetime={current:env.sceneCardLifetime};
  const open=declaration('  async function openReferenceChromosome(','  function retryChromosomeMetadata(',env),pending=open(sequence);
  if(change==='history-ABA'){env.committedDraftAcceptance.current.historyIndex=2;env.committedSceneCardLifetime.current={};env.committedDraftAcceptance.current.historyIndex=null;env.committedSceneCardLifetime.current={};}
  if(change==='workspace')env.workRef.current={id:'B'};if(change==='actor')env.statusIdentity.current={userId:'other'};if(change==='navigation')env.loadGeneration.current++;if(change==='history')env.committedDraftAcceptance.current.historyIndex=2;reject(Error('Catalog navigation failed'));await pending;assert.deepEqual(calls,change==='current'?['Catalog navigation failed']:[]);
 }
});
test('actual metadata retry claims event-time scope once and is inert after epoch or assembly token retirement',()=>{
 const token={},calls=[],env={state:{genome:'hg38'},chromosomeMetadataToken:token,chromosomeMetadataRetry:0,chromosomeMetadataScope:{current:{assembly:'hg38',token,epoch:0,pending:false}},setChromosomeMetadataStatus:value=>calls.push(['status',value]),setChromosomeMetadataRetry:update=>calls.push(['epoch',update(0)])};
 const retry=declaration('  function retryChromosomeMetadata(',null,env);retry();retry();assert.equal(calls.length,2);assert.deepEqual(calls[1],['epoch',1]);env.chromosomeMetadataScope.current={assembly:'hg38',token,epoch:1,pending:false};retry();assert.equal(calls.length,2);env.chromosomeMetadataScope.current={assembly:'hg38',token:{},epoch:0,pending:false};retry();assert.equal(calls.length,2);
});
test('App publishes metadata authority only at layout commit and threads tracked token into metadata request dependencies',async()=>{
 assert.match(app,/useLayoutEffect\(\(\)=>\{const scope=\{assembly:state.genome,records:chromosomes,[\s\S]*?chromosomeMetadataScope.current=scope/);assert.match(app,/metadataOwnerToken:chromosomeMetadataToken/);assert.match(app,/onReferenceOpen=\{openReferenceChromosome\}/);assert.match(await readFile(new URL('../src/WorkspaceViewportToolbar.jsx',import.meta.url),'utf8'),/aria-label="Chromosome metadata"/);assert.match(app,/onRetryMetadata=\{retryChromosomeMetadata\}/);
});
