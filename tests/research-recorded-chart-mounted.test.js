import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {mountedProviderUI,text,nodes} from './helpers/provider-ui-mounted.js';

for(const [field,xKey,yKey,label]of [['monthly','month','expected_benefit','Expected diagnostic benefit by month'],['trace','time','correct_posterior','Posterior probability of the correct SV']]){
 const low=field==='trace'?.25:-2,high=field==='trace'?.75:2;
 const cases=[['text','recorded legacy rows'],['object',{original:'rows'}],['null member',[null]],['gaps',[{[xKey]:-4,[yKey]:low},{[xKey]:-3,[yKey]:low},{},{[xKey]:0,[yKey]:high},{[xKey]:1,[yKey]:high},{[xKey]:'2',[yKey]:3}]],['valid',[{[xKey]:0,[yKey]:0},{[xKey]:1,[yKey]:1}]],['empty',[]],['singleton',[{[xKey]:0,[yKey]:0}]],['null',null],['false',false],['zero',0]];
 if(field==='trace')cases.push(['probability bounds',[{time:0,correct_posterior:-.1},{time:1,correct_posterior:0},{time:2,correct_posterior:1.1},{time:3,correct_posterior:1}]]);
 else cases.push(['extreme',[{month:-Number.MAX_VALUE,expected_benefit:-Number.MAX_VALUE},{month:Number.MAX_VALUE,expected_benefit:Number.MAX_VALUE}]]);
 for(const [name,rows]of cases)test(`accepted recorded ${field} chart ${name} retains exact originals and truthful geometry`,async()=>{
  const input={original:'SIMULATED chart input'},result={status:'Recorded chart '+name,[field]:rows,unknown:{retained:[17,false]}},manifest={id:'chart-'+field+'-'+name,module:'tissue',status:'completed',inputs:input,valueKind:'simulated'},record={id:manifest.id,kind:'tissue',input,result,manifest};
  const state={...applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-chart',start:0,sequence:'AACCGGTT',tracks:[]}}),researchRuns:[record]},exports=[];
  const imported=validateProjectBundle(JSON.parse(JSON.stringify({state,initial:state,events:[],revision:0})));assert.deepEqual(imported.state.researchRuns[0],record);
  await mountedProviderUI('ResearchPanel.jsx',{workspaceId:manifest.id,actorId:'recorded-chart-owner',state:imported.state,readOnly:true,replayRevision:0,onRecord(){assert.fail('recorded inspection cannot compute');},onError(message){assert.fail(message);},onInspectRun(){}},{realWorkspaceFields:true,renderFunctions:['LinePlot'],api:async()=>[],download:(...args)=>exports.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async ui=>{
   const chart=ui.all(node=>node.type==='svg'&&node.props?.['aria-label']===label),status=ui.all(node=>node.props?.['aria-label']===label+' data availability'),statusText=text(status[0]).replace(/\s+/g,'');
   if(name==='gaps'){
    assert.equal(chart.length,1);
    const lines=nodes(chart[0],node=>node.type==='polyline');assert.equal(lines.length,2,'missing rows break the original ordered trace rather than connecting across missing data');
    for(const line of lines){const points=line.props.points.trim().split(/\s+/).map(point=>point.split(',').map(Number));assert.equal(points.length,2);for(const [x,y]of points){assert.ok(Number.isFinite(x)&&x>=35&&x<=445);assert.ok(Number.isFinite(y)&&y>=12&&y<=135);}}
    const ticks=nodes(chart[0],node=>node.type==='text').map(text);assert.ok(ticks.includes('-4'));if(field==='monthly')assert.ok(ticks.includes('-2.00'),'signed supplied values remain inside the displayed axis');
    assert.match(statusText,/4availablepoints/);assert.match(statusText,/2unavailablerows/);
   }else if(name==='valid'||name==='extreme'){assert.equal(chart.length,1);const lines=nodes(chart[0],node=>node.type==='polyline');assert.equal(lines.length,1);assert.equal(nodes(chart[0],node=>node.type==='circle').length,0);assert.match(statusText,/2availablepoints/);for(const point of lines[0].props.points.split(' ')){const [x,y]=point.split(',').map(Number);assert.ok(Number.isFinite(x)&&x>=35&&x<=445);assert.ok(Number.isFinite(y)&&y>=12&&y<=135);}}
   else if(name==='singleton'){assert.equal(chart.length,1);assert.equal(nodes(chart[0],node=>node.type==='circle').length,1,'one known zero point remains visible without an invented connecting line');assert.match(statusText,/1availablepoint/);}
   else if(name==='probability bounds'){assert.equal(chart.length,1);assert.equal(nodes(chart[0],node=>node.type==='circle').length,2);assert.equal(nodes(chart[0],node=>node.type==='polyline').length,0);assert.match(statusText,/2availablepoints/);assert.match(statusText,/2unavailablerows/);}
   else{assert.equal(chart.length,0);assert.match(statusText,/unavailable|Noavailablechartpoints/);}
   assert.equal(status.length,1);
   await ui.act(async()=>ui.find(node=>node.props?.['aria-label']==='Export research result').props.onClick());assert.equal(exports.length,1);assert.deepEqual(JSON.parse(exports[0][1]),{manifest,input,result});
  });
 });
}
