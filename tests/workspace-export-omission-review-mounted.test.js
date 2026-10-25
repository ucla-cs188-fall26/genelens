import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';

test('actual export dialog reviews every omission before download without eager review of other artifacts',async()=>{
 let reviews=0,downloads=0;const omissions=Array.from({length:27},(_,index)=>({index,annotation:{label:'Original '+index},reason:'No surviving interval.'}));
 const row={id:'bed',group:'Sequence',label:'Annotations',format:'BED',filename:'annotations.bed',description:'Original intervals',review:()=>{reviews++;return {total:30,omissions};}},other={id:'fasta',group:'Sequence',label:'DNA',format:'FASTA',filename:'sequence.fasta'};
 await mountedChrome('WorkspaceExportDialog',{snapshot:{label:'Original revision',rows:[row,other]},available:true,onExport:value=>{assert.equal(value,row);downloads++;},onClose(){}},async f=>{
  const nodes=()=>f.env.nativeNodes(),button=label=>nodes().find(node=>node.tag==='button'&&node.props.children===label);
  assert.equal(reviews,0);await act(async()=>button('Sequence').props.onClick());await act(async()=>button('Annotations').props.onClick());assert.equal(reviews,1);
  assert.equal(nodes().filter(node=>node.tag==='li'&&Array.isArray(node.props.children)&&node.props.children[0]==='Annotation ').length,25);
  await act(async()=>button('Next omissions').props.onClick());assert.equal(reviews,1);assert.equal(nodes().filter(node=>node.tag==='li'&&Array.isArray(node.props.children)&&node.props.children[0]==='Annotation ').length,2);
  await act(async()=>button('Download selected artifact').props.onClick());assert.equal(downloads,1);
  await act(async()=>button('DNA').props.onClick());await act(async()=>button('Annotations').props.onClick());assert.equal(button('Previous omissions').props.disabled,true);assert.equal(reviews,2);
 });
});

test('an unavailable omission inventory is explicit and disables native download submission',async()=>{
 const row={id:'bed',group:'Workspace',label:'Annotations',format:'BED',filename:'annotations.bed',review(){throw Error('SIMULATED review failure');}};
 await mountedChrome('WorkspaceExportDialog',{snapshot:{label:'Original revision',rows:[row]},available:true,onExport(){assert.fail('No download expected');},onClose(){}},async f=>{
  const button=label=>f.env.nativeNodes().find(node=>node.tag==='button'&&node.props.children===label);
  await act(async()=>button('Annotations').props.onClick());assert.equal(button('Download selected artifact').props.disabled,true);
  assert.ok(f.env.nativeNodes().some(node=>node.props.role==='alert'&&String(node.props.children).includes('omission inventory could not be prepared')));
 });
});

test('VCF incompatibility is reviewed before download and unchanged compatible DNA is explicit',async()=>{
 const row={id:'vcf',group:'Workspace',label:'VCF',format:'VCF',filename:'difference.vcf',review:()=>({kind:'vcf',compatible:false,error:'Additional verified reference flank required.'})};
 await mountedChrome('WorkspaceExportDialog',{snapshot:{label:'Original revision',rows:[row]},available:true,onExport(){assert.fail('No incompatible download');},onClose(){}},async f=>{
  const nodes=()=>f.env.nativeNodes(),button=label=>nodes().find(node=>node.tag==='button'&&node.props.children===label);
  await act(async()=>button('VCF').props.onClick());assert.equal(button('Download selected artifact').props.disabled,true);assert.ok(nodes().some(node=>node.props['aria-label']==='VCF compatibility review'));
  assert.equal(nodes().some(node=>node.props['aria-label']==='BED omission review'),false);
  const compatible={...row,review:()=>({kind:'vcf',compatible:true,hasDifference:false})};await f.render({snapshot:{label:'Compatible original revision',rows:[compatible]}});
  await act(async()=>button('VCF').props.onClick());assert.equal(button('Download selected artifact').props.disabled,false);
  assert.ok(nodes().some(node=>node.tag==='p'&&String(node.props.children).includes('headers with no variant rows')));
 });
});
