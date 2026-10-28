import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
const state={genome:'custom',chrom:'SIMULATED-precision',start:0,sequence:'ACGTACGT',selection:null};
const walk=node=>!node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(walk)];
const find=(env,type,label)=>env.nativeNodes().find(node=>node.tag===type&&(node.props['aria-label']===label||chromeText(node)===label));
async function fixture(mode,run,extra={}){
 const calls={range:[],preview:[],annotation:[]};
 return mountedChrome('ExactTools',{state,range:{start:0,end:2},strand:'+',mode,onRange:value=>calls.range.push(value),onPreviewRange:value=>calls.preview.push(value),onPin(){},onAnnotation:value=>calls.annotation.push(value),onClose(){},onError:error=>{throw error;},...extra},value=>run({...value,calls}),{componentExport:'ExactTools'});
}
test('selection initially contains no annotation-only fields or save action',()=>fixture('select',async f=>{
 assert.equal(find(f.env,'textarea','Genomic annotation text'),undefined);
 assert.equal(find(f.env,'input','Genomic annotation color'),undefined);
 assert.equal(find(f.env,'button','Save highlight'),undefined);
 assert.deepEqual(f.calls.annotation,[]);
}));
for(const mode of ['select','highlight','text'])test(mode+' hides numeric/disjoint precision behind a closed native disclosure',()=>fixture(mode,async f=>{
 const nodes=walk(f.env.output),details=nodes.find(node=>node.props?.tag==='details');
 assert.ok(details,'native precision disclosure is required');assert.equal(details.props.open,false);
 assert.ok(walk(details).some(node=>node.props?.tag==='summary'&&chromeText(node)==='Precision selection'));
 assert.ok(walk(details).some(node=>node.props?.['aria-label']==='Selection first base'));
 assert.doesNotMatch(chromeText(f.env.output),/internal\s*\[/);
}));
test('valid numeric edit previews exact local interval without issuing selection or annotation',()=>fixture('highlight',async f=>{
 const details=f.env.nativeNodes().find(node=>node.tag==='details');
 assert.ok(details);
 await act(async()=>details.props.onToggle({currentTarget:{open:true}}));
 await act(async()=>find(f.env,'input','Selection first base').props.onChange({target:{value:'2'}}));
 assert.deepEqual(f.calls.preview,[{start:1,end:2}]);assert.deepEqual(f.calls.range,[]);assert.deepEqual(f.calls.annotation,[]);
}));
test('highlight placement choice changes only local method and keeps precise annotation fields intact',async()=>{const choices=[];await fixture('highlight',async f=>{const clicked=find(f.env,'button','Click start / click end');assert.ok(clicked);assert.equal(clicked.props['aria-pressed'],false);await act(async()=>clicked.props.onClick());assert.deepEqual(choices,['clicks']);assert.deepEqual(f.calls.annotation,[]);assert.deepEqual(f.calls.range,[]);assert.deepEqual(f.calls.preview,[]);},{onHighlightPlacementChange:value=>choices.push(value)});});
test('two-click mode has one pending target route and cannot save an older numeric selection after method choice',async()=>{const choices=[];await fixture('highlight',async f=>{await act(async()=>find(f.env,'input','Selection first base').props.onChange({target:{value:'2'}}));const oldSave=find(f.env,'button','Save highlight');assert.ok(oldSave);await act(async()=>{find(f.env,'button','Click start / click end').props.onClick();oldSave.props.onClick();});assert.deepEqual(f.calls.annotation,[],'Method choice immediately retires old numeric Save before commit');await f.render({highlightPlacement:'clicks'});assert.equal(find(f.env,'button','Save highlight'),undefined);assert.equal(find(f.env,'input','Selection first base'),undefined);await act(async()=>find(f.env,'button','Enter exact coordinates').props.onClick());await f.render({highlightPlacement:'drag'});assert.equal(find(f.env,'input','Selection first base').props.value,2,'Explicit coordinate workflow retains original draft values');assert.deepEqual(choices,['clicks','drag']);assert.deepEqual(f.calls.annotation,[]);},{onHighlightPlacementChange:value=>choices.push(value)});});
