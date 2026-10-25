import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {initialState,applyAction} from '../shared/model.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createWorkspaceDraftCommands} from '../src/workspace-editor-controller.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
const text=value=>Array.isArray(value)?value.map(text).join(''):value&&typeof value==='object'?text(value.props?.children):value==null?'':String(value);

for(const mode of ['replace','insert','delete'])test(`actual advanced ${mode} first opens exact review without issuing DNA mutation`,async()=>{
 const initial=initialState(),load={id:'load-A',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'local',start:1000,source:'SIMULATED',sequence:'AACCGGTTAACC'}},state=applyAction(initial,load),work={id:'A',owner:'actor',roles:{actor:'owner'},initial,state,events:[load],revision:1},workRef={current:work},issued=[],failures=[],selectionIntent=createSelectionIntent(),exactSelectionScope={};
 const commands=createWorkspaceDraftCommands({state,work,user:{id:'actor'},workRef,range:{start:2,end:5},editSequence:'TT',strand:'+',selectionIntent,exactSelectionScope,recoveryRetry:{current:null},readEditEvidence:()=>workRef.current,setNotice:()=>{},fail:message=>failures.push(message),action:async(type,payload,allowHistorical,navigationGeneration,id)=>{issued.push({type,payload});const event={id,userId:'actor',revision:workRef.current.revision+1,type,payload},current=workRef.current;workRef.current={...current,state:applyAction(current.state,event),events:[...current.events,event],revision:event.revision};return event;}});
 await mountedChrome('AdvancedRangeEditor',{layout:'studio',shownPanel:'edit',sequence:state.sequence,start:state.start,range:{start:2,end:5},replacementDNA:'TT',annotationLabel:'',color:'#123456',annotations:[],mutationDisabled:false,onApplyEdit:commands.applyEdit},async({env})=>{
  assert.equal(env.nativeNodes().find(node=>node.props['aria-label']==='Edit start').props.value,2);assert.equal(env.nativeNodes().find(node=>node.props['aria-label']==='Edit end').props.value,5);assert.equal(env.nativeNodes().find(node=>node.props['aria-label']==='Replacement DNA').props.value,'TT');assert.deepEqual(issued,[]);
  const label={replace:'Replace',insert:'Insert',delete:'Delete'}[mode],button=env.nativeNodes().find(node=>node.tag==='button'&&text(node.props.children).trim()===label);assert.ok(button);await act(async()=>button.props.onClick({currentTarget:button}));
  assert.deepEqual({issued,DNA:workRef.current.state.sequence},{issued:[],DNA:state.sequence},'preparation click must show review before the original operation is issued');
  assert.ok(env.nativeNodes().some(node=>node.props['aria-label']==='Review advanced DNA edit'),'an actual staged comparison must exist');assert.deepEqual(failures,[]);
 });
});
