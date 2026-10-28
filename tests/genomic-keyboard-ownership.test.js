import {primaryShortcutModifier} from '../shared/platform-shortcuts.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {keyboardControlOwnsEvent,keyboardTextOwnsEvent,KEYBOARD_CONTROL_SELECTOR} from '../shared/keyboard-ownership.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {initialState,applyAction} from '../shared/model.js';

// Compile the actual production event handler bodies, keeping dispatch/callback
// branches intact. These are event-body regressions, NOT mounted React/real DOM
// tests: closest() is mocked. Selector matching awaits the authored browser case.
const scene=(await readFile(new URL('../src/SceneInteraction.jsx',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
const app=(await readFile(new URL('../src/use-workspace-keyboard.js',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
function bodyBetween(source,start,end){const at=source.indexOf(start);assert.ok(at>=0,start);const stop=source.indexOf(end,at);assert.ok(stop>at,end);return source.slice(at+start.length,stop);}
const sceneBody=bodyBetween(scene,'    const key=event=>{','    };\n    canvas.addEventListener');
const pinBody=bodyBetween(scene,'    pinPreviewKey.current=(event,expected)=>{','    };\n    const key=event=>{');
const gestureHelpers=bodyBetween(scene,'  function highlightOwner(){','  function surfacePick(');
const appBody=bodyBetween(app,'    const shortcuts = event => {','    };\n    window.addEventListener("pointerdown", closePopups)');
function harness(modal=null){
  const state=applyAction(initialState(),{id:'keyboard-source',type:'load',payload:{genome:'custom',chrom:'A',start:100,sequence:'ACGTACGT',source:'SIMULATED'}});
  const calls=[];const latest={current:{interactionMode:'pin',state,view:{},strand:'+',enabled:true,readOnly:false,workspaceId:'workspace',userId:'user',onPinPlace:payload=>calls.push(['pin',payload]),onPinPreview:value=>calls.push(['pin-preview',value])}};
  // Compile the real ownership helpers, not an always-true ownership substitute.
  const {gestureOrigin,ownsGesture}=Function('latest','declaredSourceVersion',`function highlightOwner(){${gestureHelpers}\nreturn {gestureOrigin,ownsGesture};`)(latest,declaredSourceVersion);
  const previewRef={current:{offset:3,point:[0,0,0],origin:gestureOrigin()}};
  assert.ok(previewRef.current.origin);assert.equal(ownsGesture(previewRef.current.origin),true);
  const sceneHandler=Function('keyboardControlOwnsEvent','latest','previewRef','direction','localXAtCoordinate','setPreview','cancel','ownsGesture',`return event=>{${sceneBody}}`)(keyboardControlOwnsEvent,latest,previewRef,()=>1,coordinate=>coordinate,value=>{previewRef.current=value;calls.push(['preview',value]);},()=>calls.push(['cancel']),ownsGesture);
  const previewSurface={closest:()=>null},previewDocument={activeElement:null};
  const pinHandler=Function('latest','previewRef','direction','localXAtCoordinate','setPreview','cancel','ownsGesture','document',`return (event,expected)=>{${pinBody}}`)(latest,previewRef,()=>1,coordinate=>coordinate,value=>{previewRef.current=value;calls.push(['preview',value]);},()=>calls.push(['cancel']),ownsGesture,previewDocument);
  const noop=()=>{};
  const appHandler=Function('primaryShortcutModifier','platform','dismissTransient','authIdentity','modal','keyboardControlOwnsEvent','keyboardTextOwnsEvent','runSnapshotInspection','work','setModal','setAutomationOpen','setContextMenu','setMenuOpen','setPropertiesOpen','setAdvancedEditing','setLensOpen','setInteractionMode','setNoteEditor','document','toolOpen','activatePanel','historyIndex','readOnlyProject','undo','frameOpenedDNA','frameSelection','state','range',`return event=>{${appBody}}`)(primaryShortcutModifier,'Win32',()=>undefined,{current:{phase:'verified'}},modal,keyboardControlOwnsEvent,keyboardTextOwnsEvent,null,{id:'workspace'},value=>calls.push(['modal',value]),noop,noop,noop,value=>calls.push(['properties',value]),noop,noop,noop,noop,{querySelectorAll:()=>[],querySelector:()=>({focus:()=>calls.push(['focus-search'])})},false,noop,null,false,value=>calls.push(['undo',value]),()=>calls.push(['frame']),()=>calls.push(['frame-selection']),{start:100},{start:2,end:5});
  return {calls,latest,previewRef,dispatchPreview(key,extra={},focused=true){previewDocument.activeElement=focused?previewSurface:null;const keyEvent=event(key,previewSurface,{currentTarget:previewSurface,stopPropagation(){},...extra});pinHandler(keyEvent,previewRef.current);return keyEvent;},dispatchApp:appHandler,dispatch(event){sceneHandler(event);appHandler(event);}};
}
const neutral={closest:()=>null};
const owned={closest:selector=>selector===KEYBOARD_CONTROL_SELECTOR?{}:null};
const event=(key,target=neutral,extra={})=>({key,target,preventDefault(){this.defaultPrevented=true;},...extra});
test('actual global handlers leave tutorial/control Enter, arrows and F/N/Home to their focus owner',()=>{
  for(const key of ['Enter','ArrowLeft','ArrowRight','PageUp','PageDown','f','F','n','N','Home']){
    const handlers=harness(),before=handlers.previewRef.current;handlers.dispatch(event(key,owned));assert.deepEqual(handlers.calls,[],key);assert.equal(handlers.previewRef.current,before,key);
  }
});
test('actual handlers retain focused-preview pin placement, pin adjustment, frame/selection and properties shortcuts',()=>{
  let handlers=harness();handlers.dispatchPreview('Enter');assert.equal(handlers.calls[0][0],'pin');assert.equal(handlers.calls[0][1].offset,3);
  handlers=harness();handlers.dispatchPreview('ArrowRight');assert.equal(handlers.previewRef.current.offset,4);assert.equal(handlers.calls[0][0],'preview');
  handlers=harness();handlers.dispatch(event('Home'));assert.deepEqual(handlers.calls,[['frame']]);
  // Source/interval math is exercised with actual adapters in selection-focus;
  // this extracted event-body check proves semantic dispatch and ownership.
  handlers=harness();handlers.dispatch(event('f'));assert.deepEqual(handlers.calls,[['frame-selection']]);
  handlers=harness();handlers.dispatch(event('n'));assert.equal(handlers.calls[0][0],'properties');
  handlers=harness();handlers.dispatch(event('k',owned,{ctrlKey:true}));assert.deepEqual(handlers.calls,[['modal','commands']]);
  handlers=harness();handlers.dispatch(event('z',owned,{ctrlKey:true}));assert.equal(handlers.calls[0][0],'undo','Existing global undo from buttons stays intentional.');
  handlers=harness();handlers.dispatchPreview('Escape');assert.equal(handlers.calls[0][0],'cancel','Escape cancels the focused unissued preview.');
});
test('text owners retain native undo and contenteditable variants never invoke genomic undo or placement',()=>{
  const textSelector='input,textarea,select,[contenteditable]:not([contenteditable="false"])';
  const targets=[...['input','textarea','select'].map(tag=>({closest:selector=>selector===textSelector||selector===KEYBOARD_CONTROL_SELECTOR?{tag}:null})),...['true','','plaintext-only'].map(value=>({isContentEditable:true,contenteditable:value,closest:()=>null}))];
  for(const target of targets){for(const [key,extra] of [['z',{ctrlKey:true}],['Enter',{}],['ArrowRight',{}],['f',{}]]){const handlers=harness();handlers.dispatch(event(key,target,extra));assert.deepEqual(handlers.calls,[],key);}}
});
test('ownership includes native controls, semantic controls, tutorial prose and contenteditable variants without capturing canvas tabindex',()=>{
  for(const selector of ['button','summary','a[href]','[role="menuitem"]','[role="slider"]','.tutorial-window','.exact-tools','[contenteditable]:not([contenteditable="false"])'])assert.ok(KEYBOARD_CONTROL_SELECTOR.includes(selector));
  assert.equal(keyboardControlOwnsEvent({isContentEditable:true}),true);assert.equal(keyboardControlOwnsEvent(neutral),false);assert.equal(keyboardControlOwnsEvent(null),false);assert.ok(!KEYBOARD_CONTROL_SELECTOR.includes('[tabindex]'));
});
test('actual App modal guard suspends background undo and scene commands even when background retains focus',()=>{
 for(const target of [neutral,owned])for(const [key,extra] of [['z',{ctrlKey:true}],['z',{metaKey:true,shiftKey:true}],['Home',{}],['f',{}],['n',{}],['F3',{}],['k',{ctrlKey:true}]]){
  const handlers=harness('annotations'),keyEvent=event(key,target,extra);handlers.dispatchApp(keyEvent);assert.deepEqual(handlers.calls,[],key);assert.equal(keyEvent.defaultPrevented,undefined,'Native/default control behavior remains available');
 }
 const handlers=harness('annotations'),escape=event('Escape');handlers.dispatchApp(escape);assert.deepEqual(handlers.calls,[['modal',null]]);assert.equal(escape.defaultPrevented,true);
});

test('unfocused genomic pin keys and modified focused-preview keys do not author or nudge; focused bounds remain valid',()=>{
 for(const key of ['Enter','ArrowLeft','ArrowRight','PageUp','PageDown']){const h=harness(),before=h.previewRef.current;h.dispatch(event(key));assert.deepEqual(h.calls,[]);assert.equal(h.previewRef.current,before);h.dispatchPreview(key,{},false);assert.deepEqual(h.calls,[]);for(const modifier of ['ctrlKey','metaKey','altKey','shiftKey']){const e=h.dispatchPreview(key,{[modifier]:true});assert.equal(e.defaultPrevented,undefined);assert.deepEqual(h.calls,[]);}}
 const h=harness();h.previewRef.current.offset=0;h.dispatchPreview('ArrowLeft');assert.equal(h.previewRef.current.offset,0);for(let i=0;i<20;i++)h.dispatchPreview('ArrowRight');assert.equal(h.previewRef.current.offset,h.latest.current.state.sequence.length);h.dispatchPreview('Enter');assert.equal(h.calls.filter(call=>call[0]==='pin').length,1);assert.equal(h.calls.find(call=>call[0]==='pin')[1].offset,8);
});
