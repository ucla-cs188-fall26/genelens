import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url),source=await readFile(new URL('../src/use-workspace-keyboard.js',import.meta.url),'utf8');
const isolated=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`).replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from ${JSON.stringify(new URL('../src/'+path,import.meta.url).href)}`).replace('  useEffect(() => {','  const {window,document}=environment;\n  useEffect(() => {');
const {useWorkspaceKeyboard,setup}=await import('data:text/javascript;base64,'+Buffer.from('let environment;export function setup(value){environment=value;}\n'+isolated).toString('base64'));
const target=(kind='neutral',context=false,menu=null)=>({kind,context,menu,closest(selector){if(selector==='.viewport-context-menu')return context?this:null;if(kind==='text')return this;if(kind==='control'&&selector.includes('button'))return this;return null;}});
const key=(name,element=target(),patch={})=>({key:name,target:element,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...patch});
async function fixture(){const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20},root=createRoot(canvas),listeners=new Map(),adds=[],removes=[],calls=[],menus=[0,1].map(index=>({open:true,contains:element=>element.menu===index}));const environment={window:{addEventListener:(...args)=>{adds.push(args);listeners.set(args[0],args[1]);},removeEventListener:(...args)=>{removes.push(args);if(listeners.get(args[0])===args[1])listeners.delete(args[0]);}},document:{querySelectorAll:selector=>{assert.equal(selector,'.studio-menu[open]');return menus.filter(menu=>menu.open);},querySelector:selector=>{assert.equal(selector,'[aria-label="Search genome"]');return {focus:()=>calls.push(['focus'])};}}};setup(environment);let props={platform:'Win32',toolOpen:false,historyIndex:null,work:{id:'A'},user:{id:'u'},readOnlyProject:false,state:{genome:'hg38',chrom:'chr1',browsingReference:false,start:100,sequence:'A'.repeat(12)},range:{start:2,end:5},runSnapshotInspection:null,modal:null,authIdentity:{current:{phase:'verified'}}};for(const name of ['setContextMenu','setModal','setAutomationOpen','setMenuOpen','setPropertiesOpen','setAdvancedEditing','setLensOpen','setInteractionMode','setNoteEditor','activatePanel','undo','frameOpenedDNA','updateView','onFrameSelection'])props[name]=(...args)=>calls.push([name,...args]);function Harness(input){useWorkspaceKeyboard(input);return null;}await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});return {listeners,adds,removes,calls,menus,get props(){return props;},async render(patch={}){props={...props,...patch};await act(async()=>root.render(React.createElement(Harness,props)));},press(event){listeners.get('keydown')(event);return event;},pointer(element){listeners.get('pointerdown')({target:element});},async close(){await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}};}

test('actual keyboard hook owns exactly two listeners and delivers the latest committed semantic frame command while reading live auth ref',async()=>{
 const f=await fixture(),other=[];try{await f.render({onFrameSelection:()=>f.calls.push(['frameSelection'])});assert.deepEqual(f.adds.map(a=>a[0]),['pointerdown','keydown']);await f.render({onFrameSelection:()=>other.push('latest')});assert.equal(f.adds.length,2);f.press(key('f'));assert.deepEqual(other,['latest']);assert.equal(f.calls.length,0);f.props.authIdentity.current.phase='unknown';f.press(key('f'));assert.deepEqual(other,['latest']);f.props.authIdentity.current.phase='verified';await f.render({range:{start:3,end:6}});assert.equal(f.adds.length,4);assert.equal(f.removes.length,2);f.press(key('f'));assert.deepEqual(other,['latest','latest']);
 }finally{await f.close();assert.equal(f.listeners.size,0);assert.equal(f.removes.length,f.adds.length);}
});

test('actual shortcut priority protects source snapshots, IME229/composition/default ownership and modal focus',async()=>{
 const f=await fixture();try{await f.render({runSnapshotInspection:{workspaceId:'A'}});f.press(key('Escape'));f.press(key('k',target(),{ctrlKey:true}));assert.equal(f.calls.length,0);await f.render({runSnapshotInspection:null,modal:'rename'});for(const patch of [{isComposing:true},{keyCode:229},{defaultPrevented:true}]){f.press(key('Escape',target(),patch));assert.equal(f.calls.length,0);}const ordinary=f.press(key('Home'));assert.equal(ordinary.defaultPrevented,false);assert.equal(f.calls.length,0);const escape=f.press(key('Escape'));assert.equal(escape.defaultPrevented,true);assert.deepEqual(f.calls,[['setModal',null]]);
 }finally{await f.close();}
});

test('actual shortcuts preserve native text/control ownership and command-palette precedence',async()=>{
 const f=await fixture();try{await f.render();for(const [name,patch] of [['z',{ctrlKey:true}],['Home',{}],['f',{}],['n',{}]]){const event=f.press(key(name,target('text'),patch));assert.equal(event.defaultPrevented,false);}assert.equal(f.calls.length,0);f.press(key('k',target('text'),{metaKey:true}));assert.equal(f.calls.length,0);f.press(key('k',target('text'),{ctrlKey:true}));assert.deepEqual(f.calls,[['setModal','commands']]);f.calls.length=0;for(const name of ['Home','f','n','F3'])f.press(key(name,target('control')));assert.equal(f.calls.length,0);f.press(key('z',target(),{ctrlKey:true,shiftKey:false}));f.press(key('z',target(),{ctrlKey:true,shiftKey:true}));assert.deepEqual(f.calls,[['undo',false],['undo',true]]);await f.render({readOnlyProject:true});const count=f.calls.length;f.press(key('z',target(),{ctrlKey:true}));assert.equal(f.calls.length,count);await f.render({readOnlyProject:false,historyIndex:2});f.press(key('z',target(),{ctrlKey:true}));f.press(key('Home'));f.press(key('f'));assert.equal(f.calls.length,count);
 }finally{await f.close();}
});

test('actual Escape preserves exact close order, canonical orbit setter and native detail closure',async()=>{
 const f=await fixture();try{await f.render({toolOpen:true});f.press(key('Escape'));assert.deepEqual(f.calls,[['setAutomationOpen',false],['setContextMenu',null],['setMenuOpen',false],['setPropertiesOpen',false],['setModal',null],['setAdvancedEditing',false],['setLensOpen',false],['setInteractionMode','orbit'],['setNoteEditor',null],['activatePanel','explore']]);assert.ok(f.menus.every(menu=>!menu.open));
 }finally{await f.close();}
});

test('actual F3/N/Home/F shortcuts preserve focus, functional toggle and canonical framing delegation',async()=>{
 const f=await fixture();try{await f.render({onFrameSelection:()=>f.calls.push(['frameSelection'])});for(const name of ['F3','n','Home','f'])assert.equal(f.press(key(name)).defaultPrevented,true);assert.equal(f.calls[0][0],'focus');assert.equal(f.calls[1][0],'setPropertiesOpen');assert.equal(f.calls[1][1](true),false);assert.equal(f.calls[2][0],'frameOpenedDNA');assert.deepEqual(f.calls[3],['frameSelection']);const count=f.calls.length;f.press(key('f',target(),{altKey:true}));assert.equal(f.calls.length,count);
 }finally{await f.close();}
});

test('Delete and Backspace delete a selected scene window only when the current command accepts ownership',async()=>{
 const f=await fixture(),accepted=[];try{
  await f.render({onDeleteSelection:event=>{accepted.push(event.key);return true;}});
  for(const name of ['Backspace','Delete'])assert.equal(f.press(key(name)).defaultPrevented,true);
  assert.deepEqual(accepted,['Backspace','Delete']);
  for(const kind of ['text','control'])assert.equal(f.press(key('Backspace',target(kind))).defaultPrevented,false);
  const count=accepted.length;
  assert.equal(f.press(key('Delete',target(),{metaKey:true})).defaultPrevented,false);
  assert.equal(accepted.length,count);
  await f.render({onDeleteSelection:()=>false});
  assert.equal(f.press(key('Backspace')).defaultPrevented,false);
  await f.render({historyIndex:1,onDeleteSelection:()=>{throw Error('history cannot delete');}});
  assert.equal(f.press(key('Delete')).defaultPrevented,false);
 }finally{await f.close();}
});

test('actual pointerdown popup lifecycle preserves context containment and inside/outside native menus',async()=>{
 const f=await fixture();try{await f.render();f.pointer(target('neutral',true,0));assert.equal(f.calls.length,0);assert.equal(f.menus[0].open,true);assert.equal(f.menus[1].open,false);f.pointer(target());assert.deepEqual(f.calls,[['setContextMenu',null]]);assert.ok(f.menus.every(menu=>!menu.open));
 }finally{await f.close();}
});

test('keyboard hook preserves original dependencies plus rootRef and explicit keyboard platform and App late controller initialization position',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),panel=app.indexOf('  function activatePanel('),call=app.indexOf('  useWorkspaceKeyboard('),history=app.indexOf('  const historyTarget =');assert.ok(panel<call&&call<history);assert.match(source,/\[toolOpen, historyIndex, work\?\.id, user\?\.id, readOnlyProject, state.genome, state.chrom, state.browsingReference, state.start, state.sequence.length, range.start, range.end,runSnapshotInspection,modal,rootRef,platform\]/);assert.match(app,/useWorkspaceKeyboard\(\{rootRef:workspaceRoot,/);assert.doesNotMatch(source,/useRef|useState|useMemo|useCallback|useSyncExternalStore/);assert.match(source,/authIdentity.current.phase!==\'verified\'/);assert.doesNotMatch(app,/const closePopups = event|const shortcuts = event/);
});

test('explicit root owns popup queries and null root cannot fall back to another workspace',async()=>{
 const f=await fixture();let queries=0;const element=target(),owned={isConnected:true,contains:node=>node===element,querySelectorAll:()=>{queries++;return [f.menus[0]];}},rootRef={current:owned};try{await f.render({rootRef});f.pointer(element);assert.equal(queries,1);assert.equal(f.menus[0].open,false);assert.equal(f.menus[1].open,true);f.calls.length=0;rootRef.current=null;f.pointer(element);assert.equal(queries,1);assert.deepEqual(f.calls,[]);}finally{await f.close();}
});


test('actual Mac keyboard preserves native Ctrl-K, browser system modifiers and input undo while Cmd-K opens palette',async()=>{const f=await fixture();try{await f.render({platform:'MacIntel'});for(const patch of [{ctrlKey:true},{metaKey:true,altKey:true},{metaKey:true,shiftKey:true},{metaKey:true,ctrlKey:true}])assert.equal(f.press(key('k',target('text'),patch)).defaultPrevented,false);assert.equal(f.calls.length,0);assert.equal(f.press(key('k',target('text'),{metaKey:true})).defaultPrevented,true);assert.deepEqual(f.calls,[['setModal','commands']]);f.calls.length=0;assert.equal(f.press(key('z',target('text'),{metaKey:true})).defaultPrevented,false);assert.equal(f.press(key('z',target(),{ctrlKey:true})).defaultPrevented,false);f.press(key('z',target(),{metaKey:true}));assert.deepEqual(f.calls,[['undo',undefined]]);}finally{await f.close();}});
