import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {prepareAdvancedEditPreview} from '../shared/advanced-edit-preview.js';
import {initialState,applyAction} from '../shared/model.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createWorkspaceDraftCommands} from '../src/workspace-editor-controller.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {mountedAdvancedEditReview} from './helpers/mounted-advanced-edit-review.js';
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

const button=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&text(node.props.children).trim()===label);
const field=(env,label)=>env.nativeNodes().find(node=>node.props['aria-label']===label);
const click=async node=>{assert.ok(node);assert.notEqual(node.props.disabled,true);await act(async()=>node.props.onClick({currentTarget:node}));};
const review=env=>env.nativeNodes().find(node=>node.props['aria-label']==='Review advanced DNA edit');

for(const strand of ['+','-'])test(`${strand}: actual owned pair requires separate Confirm and preserves original exact payload`,()=>mountedAdvancedEditReview(async({env,f})=>{
 await click(button(env,'Replace'));assert.ok(review(env));assert.deepEqual(f.issued,[]);assert.deepEqual(f.feedback,[]);assert.deepEqual(f.drafts,[]);await click(button(env,'Confirm replacement'));assert.deepEqual(f.issued.map(({type,payload})=>({type,payload})),[{type:'edit',payload:{start:2,end:5,sequence:'TT'}}]);assert.equal(f.workRef.current.state.sequence,'AATTGTTAACC');assert.equal(f.fields.replacementDNA,'TT');
},{strand}));

test('Cancel and explicit Close retain fields; literal old Confirm/Close cannot adopt a reopened review',()=>mountedAdvancedEditReview(async({env,f})=>{
 await click(button(env,'Replace'));const oldConfirm=button(env,'Confirm replacement').props.onClick,oldClose=field(env,'Close advanced editor').props.onClick;
 await click(button(env,'Cancel review'));assert.equal(review(env),undefined);assert.equal(f.fields.replacementDNA,'TT');assert.deepEqual(f.issued,[]);
 await click(button(env,'Insert'));await act(async()=>oldConfirm());assert.deepEqual(f.issued,[]);await click(field(env,'Close advanced editor'));assert.equal(f.closed,1);assert.equal(review(env),undefined);assert.equal(f.fields.range.start,2);
 await click(button(env,'Replace'));const current=review(env);await act(async()=>{oldClose();oldConfirm();});assert.equal(f.closed,1);assert.ok(review(env)===current,'old controls must not close or replace the fresh review');assert.deepEqual(f.issued,[]);
}));

test('neutral view receipt preserves the original review and held current Confirm callback',()=>mountedAdvancedEditReview(async({env,render,f})=>{
 await click(button(env,'Replace'));const original=review(env),confirm=button(env,'Confirm replacement').props.onClick;
 f.canonical({id:'view',userId:'actor',type:'view',payload:{center:1006,span:72}});await render({});assert.ok(review(env)===original);assert.deepEqual(f.issued,[]);await act(async()=>confirm());assert.equal(f.issued.length,1);assert.deepEqual(f.issued[0].payload,{start:2,end:5,sequence:'TT'});
}));

test('real shared setter ABA before React cannot grant old Confirm even when text returns',()=>mountedAdvancedEditReview(async({env,f})=>{
 await click(button(env,'Replace'));const confirm=button(env,'Confirm replacement').props.onClick;
 await act(async()=>{f.setReplacement('AA');f.setReplacement('TT');});assert.equal(f.fields.replacementDNA,'TT');await act(async()=>confirm());assert.deepEqual(f.issued,[]);assert.ok(f.failures.some(reason=>/target changed/.test(reason)));
 await click(button(env,'Replace'));await click(button(env,'Confirm replacement'));assert.equal(f.issued.length,1);
}));

test('field change retires review before parent setter, while semantic no-op does not kill current controls',()=>mountedAdvancedEditReview(async({env,f})=>{
 await click(button(env,'Replace'));const confirm=button(env,'Confirm replacement').props.onClick,event={target:{value:'G'}};await act(async()=>field(env,'Replacement DNA').props.onChange(event));assert.equal(f.fields.replacementDNA,'G');assert.ok(f.fieldEvents.at(-1).event===event);assert.equal(review(env),undefined);await act(async()=>confirm());assert.deepEqual(f.issued,[]);
 await click(button(env,'Replace'));const currentToken=f.intent.capture(),count=f.fieldEvents.length;await act(async()=>field(env,'Edit start').props.onChange({target:{value:'02'}}));assert.equal(f.fieldEvents.length,count);assert.equal(f.intent.isCurrent(currentToken),true);await click(button(env,'Confirm replacement'));assert.equal(f.issued.length,1);assert.equal(f.issued[0].payload.sequence,'G');
}));

test('precommit owner retirement denies old Confirm, Close and field writer without touching fresh UI',()=>mountedAdvancedEditReview(async({env,render,f})=>{
 await click(button(env,'Replace'));const confirm=button(env,'Confirm replacement').props.onClick,close=field(env,'Close advanced editor').props.onClick,change=field(env,'Replacement DNA').props.onChange;
 const next={};f.uiCurrent=next;await act(async()=>{confirm();close();change({target:{value:'AAAA'}});});assert.deepEqual(f.issued,[]);assert.equal(f.closed,0);assert.equal(f.fieldEvents.length,0);
 await render({uiOwner:next});assert.equal(review(env),undefined);await click(button(env,'Replace'));await click(button(env,'Confirm replacement'));assert.equal(f.issued.length,1);
}));

test('partially wired pair cannot fall back to the old mutation callback and communicates readonly fields',async()=>{
 for(const pair of ['prepare-only','confirm-only','scope-only'])await mountedAdvancedEditReview(async({env,f})=>{assert.equal(button(env,'Replace').props.disabled,true);assert.equal(field(env,'Replacement DNA').props.readOnly,true);await act(async()=>button(env,'Replace').props.onClick());assert.deepEqual(f.issued,[]);assert.equal(review(env),undefined);assert.ok(env.nativeNodes().some(node=>node.tag==='p'&&text(node.props.children).includes('review connection is unavailable')));},{pair});
});

test('one held Confirm continues original operation after newer field text without duplicate or stale UI update',()=>mountedAdvancedEditReview(async({env,f})=>{
 let release;f.waitForIssue=new Promise(resolve=>{release=resolve;});await click(button(env,'Replace'));const confirm=button(env,'Confirm replacement').props.onClick;let first,second;
 await act(async()=>{first=confirm();second=confirm();});assert.equal(f.issued.length,1);assert.ok(first===second,'same pending review must reuse its original flight');await act(async()=>field(env,'Replacement DNA').props.onChange({target:{value:'A'}}));assert.equal(review(env),undefined);assert.equal(f.fields.replacementDNA,'A');
 await act(async()=>{release();await first;});assert.equal(f.issued.length,1);assert.equal(f.fields.replacementDNA,'A');assert.equal(f.workRef.current.state.sequence,'AATTGTTAACC');assert.equal(review(env),undefined);
}));

test('invalid raw replacement remains correctable; empty replacement is an explicit deletion review',()=>mountedAdvancedEditReview(async({env,f})=>{
 await act(async()=>field(env,'Replacement DNA').props.onChange({target:{value:'Z'}}));await click(button(env,'Replace'));assert.equal(review(env),undefined);assert.equal(f.fields.replacementDNA,'Z');assert.deepEqual(f.issued,[]);assert.deepEqual(f.feedback,[]);assert.ok(env.nativeNodes().some(node=>node.props.role==='status'&&text(node.props.children).includes('IUPAC DNA')));
 await act(async()=>field(env,'Replacement DNA').props.onChange({target:{value:''}}));await click(button(env,'Replace'));assert.ok(review(env));assert.ok(env.nativeNodes().some(node=>node.tag==='p'&&text(node.props.children)==='The empty replacement deletes this interval.'));await click(button(env,'Confirm deletion'));assert.deepEqual(f.issued[0].payload,{start:2,end:5,sequence:''});assert.equal(f.workRef.current.state.sequence,'AAGTTAACC');
}));

test('Insert review uses its original boundary even when the unused End field is outside the sequence',()=>mountedAdvancedEditReview(async({env,f})=>{
 await act(async()=>field(env,'Edit end').props.onChange({target:{value:'999'}}));assert.equal(f.fields.range.end,999);await click(button(env,'Insert'));assert.ok(review(env));assert.ok(env.nativeNodes().some(node=>node.tag==='p'&&text(node.props.children).includes('Boundary between working bases 2 and 3')));assert.deepEqual(f.issued,[]);await click(button(env,'Confirm insertion'));assert.deepEqual(f.issued[0].payload,{start:2,end:2,sequence:'TT'});
}));

test('readonly mutation gate preserves local range fields while refusing staging or DNA mutation',()=>mountedAdvancedEditReview(async({env,render,f})=>{
 f.editable=false;await render({mutationDisabled:true});assert.equal(field(env,'Edit start').props.readOnly,false);await act(async()=>field(env,'Edit start').props.onChange({target:{value:'3'}}));assert.equal(f.fields.range.start,3);assert.equal(button(env,'Replace').props.disabled,true);await act(async()=>button(env,'Replace').props.onClick());assert.equal(review(env),undefined);assert.deepEqual(f.issued,[]);assert.deepEqual(f.feedback,[]);
}));

test('large changed sequences stay bounded on screen while preserving complete field bytes and payload',()=>mountedAdvancedEditReview(async({env,f})=>{
 const input='AC'.repeat(200);await act(async()=>field(env,'Replacement DNA').props.onChange({target:{value:input}}));await click(button(env,'Replace'));assert.ok(review(env));assert.equal(field(env,'Replacement DNA').props.value,input);assert.ok(env.nativeNodes().filter(node=>node.tag==='pre').every(node=>text(node.props.children).length<400));assert.ok(button(env,'Export complete comparison'));await click(button(env,'Confirm replacement'));assert.equal(f.issued[0].payload.sequence,input);assert.equal(f.workRef.current.state.sequence.length,409);
}));

test('unmount retires literal Confirm without issuing an operation',async()=>{
 let retained;await mountedAdvancedEditReview(async({env,f})=>{await click(button(env,'Replace'));retained={confirm:button(env,'Confirm replacement').props.onClick,f};});await act(async()=>retained.confirm());assert.deepEqual(retained.f.issued,[]);
});

for(const [sequence,boundary,expected] of [['ACGT',4,'After working base 4'],['',0,'Empty working sequence; insertion boundary 0']])test('insertion review describes actual sequence boundary '+boundary+' length '+sequence.length,()=>mountedChrome('AdvancedRangeEditor',{layout:'studio',shownPanel:'edit',sequence,start:1000,range:{start:boundary,end:boundary},replacementDNA:'TT',annotationLabel:'',color:'#123456',annotations:[],onApplyEdit(){}},async({env})=>{await click(button(env,'Insert'));assert.ok(env.nativeNodes().some(node=>node.tag==='p'&&text(node.props.children).includes(expected)));assert.ok(env.nativeNodes().some(node=>node.tag==='p'&&text(node.props.children).includes('origin-adjusted working boundary')));}));

test('held confirmation communicates checking without claiming server success',()=>mountedAdvancedEditReview(async({env,f})=>{let release;f.waitForIssue=new Promise(resolve=>{release=resolve;});await click(button(env,'Replace'));let pending;await act(async()=>{pending=button(env,'Confirm replacement').props.onClick();});assert.ok(env.nativeNodes().some(node=>node.props.role==='status'&&text(node.props.children).includes('Checking current edit review')));await act(async()=>{release();await pending;});}));

test('proven not-issued result states that no edit was sent alongside precise refusal reason',async()=>{const owner={},preview=prepareAdvancedEditPreview({mode:'replace',state:{sequence:'ACGT',start:1000},range:{start:1,end:2},replacementDNA:'T'});await mountedChrome('AdvancedRangeEditor',{layout:'studio',shownPanel:'edit',sequence:'ACGT',start:1000,range:{start:1,end:2},replacementDNA:'T',annotationLabel:'',color:'#123456',annotations:[],reviewScope:{owner,isCurrent:()=>true},onPrepareEdit:()=>({prepared:true,preview,receipt:{}}),onConfirmEdit:()=>({issued:false,reason:'The selected target changed.'})},async({env})=>{await click(button(env,'Replace'));await click(button(env,'Confirm replacement'));assert.ok(env.nativeNodes().some(node=>node.props.role==='status'&&text(node.props.children)==='This review was not sent. The selected target changed.'));});});
