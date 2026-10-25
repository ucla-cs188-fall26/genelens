import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';
import {applyAction,initialState} from '../shared/model.js';
const require=createRequire(import.meta.url),url=new URL('../src/ViewportInkList.jsx',import.meta.url);let source=await readFile(url,'utf8');assert.ok(source.includes('return <section'));source=source.replace('return <section','captured=<section');const end=source.lastIndexOf('\n}');source=source.slice(0,end)+'\nreturn null;'+source.slice(end)+'\nexport let captured;';source=source.replace(/from ['"]([^'"]+)['"]/g,(_,path)=>`from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)}`);const {code}=await transform(source,{loader:'jsx',format:'esm'}),module=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){return Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(node.props?.children):node==null?'':String(node);}
function model(count){let state=initialState();for(let index=0;index<count;index++)state=applyAction(state,{id:`ink-${index}`,type:'freeformAnnotation',userId:'u',payload:{color:'#123456',label:'',points:[[.1,.1],[.2,.2]],anchor:{genome:'custom',chrom:'local',sceneLevel:'sequence',center:1000+index,span:72}}});return state;}
async function fixture(count){const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20},root=createRoot(canvas),actions=[],errors=[];let state=model(count),closed=false,props={workspaceId:'A',userId:'u',isLive:true,readOnly:false,annotations:state.freeformAnnotations,onError:error=>errors.push(error)};
 props.onRemove=async id=>{actions.push({type:'removeFreeformAnnotation',payload:{id}});state=applyAction(state,actions.at(-1));props={...props,annotations:state.freeformAnnotations};root.render(React.createElement(module.default,props));};
 const close=async()=>{if(closed)return;closed=true;try{await act(async()=>root.unmount());}finally{if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(module.default,props)));};try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});}catch(error){try{await close();}catch(cleanup){throw new AggregateError([error,cleanup]);}throw error;}
 return {actions,errors,render,close,get state(){return state;},get tree(){return module.captured;},button:name=>nodes(module.captured).find(node=>node.type==='button'&&(node.props['aria-label']===name||text(node)===name)),async click(name){const button=this.button(name);assert.ok(button,name);assert.notEqual(button.props.disabled,true);await act(async()=>button.props.onClick());}};
}

test('seventh unlabeled viewport stroke is independently removable without deleting six newer strokes',async()=>{
 const f=await fixture(7);try{assert.equal(nodes(f.tree).filter(node=>node.props?.['aria-label']?.startsWith('Remove freeform annotation')).length,6);await f.click('Older viewport annotations');assert.ok(f.button('Remove freeform annotation ink-0'));assert.match(text(f.tree),/view-bound marks, not genomic intervals/);await f.click('Remove freeform annotation ink-0');assert.deepEqual(f.actions,[{type:'removeFreeformAnnotation',payload:{id:'ink-0'}}]);assert.deepEqual(f.state.freeformAnnotations.map(ink=>ink.id),['ink-1','ink-2','ink-3','ink-4','ink-5','ink-6']);assert.match(text(f.tree),/Page 1 of 1/);}
 finally{await f.close();}
});

test('all two hundred canonical viewport records remain reachable in newest-first pages of at most six',async()=>{
 const f=await fixture(200);try{const seen=[];for(let page=0;page<34;page++){const controls=nodes(f.tree).filter(node=>node.props?.['aria-label']?.startsWith('Remove freeform annotation'));assert.ok(controls.length>0&&controls.length<=6);seen.push(...controls.map(node=>node.props['aria-label'].replace('Remove freeform annotation ','')));const next=f.button('Older viewport annotations');if(page<33){assert.equal(next.props.disabled,false);await f.click('Older viewport annotations');}else assert.equal(next.props.disabled,true);}assert.deepEqual(seen,Array.from({length:200},(_,index)=>`ink-${199-index}`));assert.deepEqual(f.actions,[]);assert.equal(f.state.freeformAnnotations.length,200);}
 finally{await f.close();}
});

test('retained owner callbacks and page intents cannot act after workspace/account/history/permission ABA or unmount',async()=>{
 for(const change of [{workspaceId:'B'},{userId:'other'},{isLive:false},{readOnly:true}]){const f=await fixture(7);try{const remove=f.button('Remove freeform annotation ink-6'),older=f.button('Older viewport annotations');await f.click('Older viewport annotations');await f.render(change);assert.match(text(f.tree),/Page 1 of 2/);await f.render({workspaceId:'A',userId:'u',isLive:true,readOnly:false});await act(async()=>{await remove.props.onClick();older.props.onClick();});assert.deepEqual(f.actions,[]);assert.match(text(f.tree),/Page 1 of 2/);const current=f.button('Remove freeform annotation ink-6');await f.close();await act(async()=>current.props.onClick());assert.deepEqual(f.actions,[]);}finally{await f.close();}}
});

test('current removal errors remain actionable, stale errors do not overwrite a newer owner',async()=>{
 for(const stale of [false,true]){const f=await fixture(1);let reject;try{await f.render({onRemove:()=>new Promise((_,no)=>{reject=no;})});let pending;await act(async()=>{pending=f.button('Remove freeform annotation ink-0').props.onClick();});if(stale)await f.render({workspaceId:'B'});await act(async()=>{reject(Error('Removal failed'));await pending;});assert.deepEqual(f.errors,stale?[]:['Removal failed']);}finally{await f.close();}}
});

test('actual App removal seam checks canonical owner/live permission before issuing existing removal action',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),scope=app.indexOf('<ViewportInkList '),token='onRemove={',start=app.indexOf(token,scope);assert.ok(scope>=0&&start>scope);let depth=1,quote=null,index=start+token.length;const first=index;for(;index<app.length;index++){const c=app[index];if(quote){if(c==='\\'){index++;continue;}if(c===quote)quote=null;continue;}if(['"',"'",'`'].includes(c)){quote=c;continue;}if(c==='{')depth++;if(c==='}'&&!--depth)break;}const expression=app.slice(first,index);
 const capabilityStart=app.indexOf('  function canDispatchWorkspaceRecovery(){'),capabilityEnd=app.indexOf('  useWorkspaceRecovery(',capabilityStart);assert.ok(capabilityStart>=0&&capabilityEnd>capabilityStart);const capabilitySource=app.slice(capabilityStart,capabilityEnd);
 for(const context of ['current','workspace','actor','history','viewer','navigation','scope']){const calls=[],env={currentInkConnection:()=>context!=='scope',work:{id:'A'},user:{id:'u'},workRef:{current:{id:'A',owner:'u',roles:{u:'owner'}}},statusIdentity:{current:{userId:'u'}},committedDraftAcceptance:{current:{historyIndex:null}},navigationPreviewRef:{current:null},action:(...args)=>calls.push(args)};env.canDispatchWorkspaceRecovery=Function(...Object.keys(env),capabilitySource+'return canDispatchWorkspaceRecovery;')(...Object.values(env));const remove=Function(...Object.keys(env),`return (${expression});`)(...Object.values(env));if(context==='workspace')env.workRef.current={id:'B',owner:'u'};if(context==='actor')env.statusIdentity.current.userId='other';if(context==='history')env.committedDraftAcceptance.current.historyIndex=2;if(context==='viewer')env.workRef.current={id:'A',owner:'owner',roles:{u:'viewer'}};if(context==='navigation')env.navigationPreviewRef.current={workspaceId:'A'};if(['history','viewer','navigation'].includes(context))assert.throws(()=>remove('ink-0'),/live, editable workspace and finish navigation/);else remove('ink-0');assert.deepEqual(calls,context==='current'?[['removeFreeformAnnotation',{id:'ink-0'}]]:[]);}
});
