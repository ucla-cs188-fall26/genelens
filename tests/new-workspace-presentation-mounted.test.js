import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
const base=()=>({name:'Retained name',sequence:'',preview:{records:[{id:'sequence',sequence:''}],error:null}});
const primary=nodes=>nodes.find(node=>node.type==='button'&&node.props.className==='primary');
const mount=(props,run)=>mountedChrome('WorkspaceCreationDialogs',props,run,{componentExport:'NewWorkspaceDialog'});

test('actual New workspace field has explicit accessible name and delegates original controlled values/events',()=>{
 const calls=[],props={...base(),sequence:'ACGN',onNameChange:event=>calls.push(['name',event]),onSequenceChange:event=>calls.push(['DNA',event]),onCreate:()=>calls.push(['create'])};
 return mount(props,async({all,env,render})=>{
  const input=all.find(node=>node.type==='input'),dna=all.find(node=>node.type==='textarea');assert.ok(input);assert.equal(input.props.value,props.name);assert.equal(dna.props.value,'ACGN');
  const referenced=String(input.props['aria-labelledby']||'').split(/\s+/).filter(Boolean).map(id=>all.filter(node=>node.props.id===id)).flat();const labels=typeof input.props.id==='string'?all.filter(node=>node.type==='label'&&node.props.htmlFor===input.props.id):[];
  const accessibleName=input.props['aria-label']||[...referenced,...labels].map(chromeText).join(' ');assert.equal(accessibleName,'Workspace name');assert.deepEqual(calls,[]);
  const event={target:{value:'Newer untouched name'}};await act(async()=>input.props.onChange(event));assert.ok(calls[0][1]===event);assert.equal(calls[0][0],'name');assert.equal(dna.props.onChange,props.onSequenceChange);
  const native=env.nativeNodes().find(node=>node.tag==='input');await render({name:'Newer untouched name'});assert.ok(env.nativeNodes().find(node=>node.tag==='input')===native,'presentation changes preserve same actual name field');
 });
});

for(const count of [1,3])test(`actual Create action declares exactly${count} previewed workspace(s) without issuing early`,()=>{
 const calls=[],records=Array.from({length:count},(_,index)=>({id:'record-'+index,sequence:index?'TT':'ACGT'}));return mount({...base(),preview:{records,error:null},onCreate:()=>calls.push('create')},async({all})=>{const button=primary(all);assert.ok(button);assert.equal(chromeText(button).trim(),`Create ${count} ${count===1?'workspace':'workspaces'}`);assert.equal(button.props.disabled,false);assert.deepEqual(calls,[]);const status=all.find(node=>node.props.role==='status');assert.ok(chromeText(status).startsWith(count+' separate record(s):'));for(const record of records)assert.ok(chromeText(status).includes(record.id));await act(async()=>button.props.onClick());assert.deepEqual(calls,['create']);});
});

test('pending and invalid previews keep existing native fields and original submit gates',()=>{
 const change=()=>{},close=()=>{},create=()=>{};return mount({...base(),pending:true,onNameChange:change,onClose:close,onCreate:create},async({all,env,render})=>{assert.equal(primary(all).props.disabled,true);assert.equal(primary(all).props.onClick,create);const input=all.find(node=>node.type==='input');assert.equal(input.props.disabled,undefined);assert.equal(input.props.readOnly,undefined);assert.equal(input.props.onChange,change);assert.ok(all.some(node=>node.props.role==='status'&&chromeText(node).includes('Closing does not cancel')));assert.equal(env.nativeNodes().find(node=>node.props['aria-label']==='Close dialog').props.onClick,close);const next=await render({pending:false,preview:{records:[],error:'Invalid DNA'}});assert.equal(primary(next).props.disabled,true);assert.ok(next.some(node=>node.props.role==='status'&&chromeText(node)==='Invalid DNA'));});
});
