import {privateInspectionFixture} from './helpers/private-inspection-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {writeWorkspaceToolUserDraft} from '../src/use-workspace-field.js';
const research=await readFile(new URL('../src/ResearchPanel.jsx',import.meta.url),'utf8'),optimization=await readFile(new URL('../src/OptimizationPanel.jsx',import.meta.url),'utf8'),proposal=await readFile(new URL('../src/SequenceProposal.jsx',import.meta.url),'utf8');
function attribute(source,marker,name){const anchor=source.indexOf(marker),start=source.indexOf(name+'={',anchor);assert.ok(anchor>=0&&start>anchor);let depth=1,quote=null,i=start+name.length+2;const first=i;for(;i<source.length;i++){const c=source[i];if(quote){if(c==='\\'){i++;continue;}if(c===quote)quote=null;continue;}if(['"',"'",'`'].includes(c)){quote=c;continue;}if(c==='{')depth++;if(c==='}'&&!--depth)break;}assert.equal(depth,0);return source.slice(first,i);}
function callback(expression,env){return Function(...Object.keys(env),`return (${expression});`)(...Object.values(env));}

test('actual proposal/simulation source JSON input handlers consume user intent before changing controlled draft',()=>{
 for(const [source,marker] of [[research,'id="research-input"'],[optimization,'id="solver-input"']]){
  // Ordering-only adapter starts with a current permitted owner; real mounted cohorts verify retirement.
  const calls=[],env={...privateInspectionFixture(),ownsDispatch:()=>true,readOnly:false,writeWorkspaceToolUserDraft,onInputIntent:()=>calls.push(['intent']),importJson:{invalidate:()=>calls.push(['invalidate'])},classifierChoice:{current:0},setInput:value=>calls.push(['input',value]),binding:{edit:value=>calls.push(['input',value])}};
  const edit=callback(attribute(source,marker,'onChange'),env);edit({target:{value:'new deliberate JSON'}});assert.deepEqual(calls,[['intent'],['invalidate'],['input','new deliberate JSON']]);
  assert.ok(!/onInputIntent/.test(source.slice(source.indexOf('  async function run()'),source.indexOf('  async function run()')+100)),'Async solver completion is not a human-input callback');
 }
});

test('actual simulation read choice signals deliberate intent while proposal itself remains immutable review',async()=>{
 const calls=[],env={timelineCurrent:()=>true,onInputIntent:()=>calls.push(['intent']),setReadIndex:value=>calls.push(['read',value])};
 const declaration=research.match(/  function changeTimeline\(event\)\{[^\n]+\}/)?.[0];assert.ok(declaration);
 env.changeTimeline=Function(...Object.keys(env),declaration+';return changeTimeline;')(...Object.values(env));
 const change=callback(attribute(research,'aria-label="Simulation read timeline"','onChange'),env);change({target:{value:'3'}});assert.deepEqual(calls,[['intent'],['read',3]]);
 assert.doesNotMatch(proposal,/<(?:input|textarea)\b/,'Proposal is immutable prepared comparison, not an editable candidate field');assert.match(proposal,/onCreate\(proposal\.candidate,/);assert.match(proposal,/prepareSequenceProposal\(manifest,result,state\)/);
 // Saved run selection is a human replacement of the prepared proposal source;
 // source/manifest completion paths do not invoke this intent callback.
 const selected={id:'recorded',kind:'motif',input:{sequence:'ACGT'},result:{hits:[]},manifest:null},savedCalls=[];let permitted=true;
 const savedEnv={...privateInspectionFixture(),returnFocus:{captureInvoker(node){assert.equal(node,undefined,'extracted callback has no DOM invoker');return null;},bindInvoker(ticket,value){assert.equal(ticket,null);assert.equal(value,null,'ordering-only inspection stub publishes no source');}},a:selected,state:{analyses:[selected]},reverseIndex:0,ownedInspectionRequired:false,recordedInspection:undefined,ownsInspectionCommand:()=>permitted,onInputIntent:()=>savedCalls.push('intent'),importJson:{invalidate:()=>savedCalls.push('json-import')},importAncestryPanel:{invalidate:()=>savedCalls.push('panel-import')},inspectRecorded:()=>{savedCalls.push('recorded');return true;},onInspectRun:()=>savedCalls.push('app')};
 const saved=callback(attribute(optimization,'key={a.id}','onClick'),savedEnv);await saved();assert.deepEqual(savedCalls,['intent','json-import','panel-import','recorded','app'],'permitted original Saved selection consumes intent before replacing recorded source');
 savedCalls.length=0;permitted=false;await saved();assert.deepEqual(savedCalls,[],'retired command cannot emit a new source intent');
 permitted=true;await callback(attribute(optimization,'key={a.id}','onClick'),{...savedEnv,ownedInspectionRequired:true})();assert.deepEqual(savedCalls,[],'required admission waiting never falls back to legacy source replacement');
});

test('actual permitted human Run consumes newer producer intent before asynchronous computation starts',async()=>{
 for(const source of [research,optimization]){
  const start=source.indexOf('  async function run()'),end=source.indexOf('    setBusy(true);',start);assert.ok(start>=0&&end>start);const prefix=source.slice(start,end)+'\n}';
  // This extracted producer-intent unit starts with a current permitted owner;
  // actual strict actor retirement is exercised by mounted panel cohorts.
  const calls=[],env={...privateInspectionFixture(),preparationReady:()=>true,ownsDispatch:()=>true,mutationBlocked:false,busy:false,binding:{preparing:false},kind:'codon',capturePermission:()=>()=>true,runManifest:null,input:'{}',unresolvedRunBlocksSubmission:()=>false,onInputIntent:()=>calls.push('intent'),historyIntent:{capture:()=>()=>true,captureOwner:()=>()=>true}};
  env.codonEligibility=codonOptimizerEligibility(JSON.parse(env.input));
  const run=Function('env',`with(env){${prefix};return run;}`)(env);await run();assert.deepEqual(calls,['intent']);
  env.mutationBlocked=true;await run();assert.deepEqual(calls,['intent']);env.mutationBlocked=false;env.unresolvedRunBlocksSubmission=()=>true;await run();assert.deepEqual(calls,['intent']);
 }
});
import {codonOptimizerEligibility} from '../shared/codon-optimizer-eligibility.js';
