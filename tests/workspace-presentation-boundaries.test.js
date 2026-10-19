import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {fixture} from './helpers/modal-focus-fixture.js';

const require=createRequire(import.meta.url);
async function loadProduction(name,substitutions){
  let source=await readFile(new URL(`../src/${name}.jsx`,import.meta.url),'utf8');
  source=source.replace('from "react"',`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`);
  for(const [before,after] of substitutions)source=source.replace(before,after);
  if(name==='WorkspaceModal')source='let capture;export function setup(fn){capture=value=>{fn(value);return null;};}\n'+source.replace('return (','return capture(');
  const {code}=await transform(source,{loader:'jsx',format:'esm'});
  const module=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  if(module.setup)module.default.setup=module.setup;
  return module.default;
}
const Modal=await loadProduction('WorkspaceModal',[
  ['import { X } from "lucide-react";','const X="test-icon";'],
  ["import WindowResize from './PersistedWindowResize.jsx';",'const WindowResize="test-resize";'],
  ["from './use-modal-focus.js'",`from ${JSON.stringify(new URL('../src/use-modal-focus.js',import.meta.url).href)}`],
  ["from './modal-backdrop-intent.js'",`from ${JSON.stringify(new URL('../src/modal-backdrop-intent.js',import.meta.url).href)}`],
]);

// Actual production component/hooks mount under React. JSX host nodes are
// captured rather than rendered, so DOM refs intentionally remain null here;
// these tests prove presentation/caller identity, not focus lifecycle. The real
// focus hook and fake-document lifecycle have separate mounted regression tests.
async function mountedModal(props,run){
 const priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,priorDocument=globalThis.document,f=fixture();let backdrop;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.document=f.doc;Modal.setup(value=>backdrop=value);
 const canvas={width:20,height:20},root=createRoot(canvas);
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Modal,props)));await run(backdrop);}
 finally{await act(async()=>root.unmount());if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument;}
}
const SceneBoundary=await loadProduction('SceneBoundary',[
  ["import GraphicsRecoveryNotice from './GraphicsRecoveryNotice.jsx';",'const GraphicsRecoveryNotice="test-recovery";'],
]);

test('production modal keeps dialog DOM, children and resize contract unchanged',async()=>{
  const child={marker:'unchanged-child'},close=()=>{};
  await mountedModal({title:'Import into BioLens',onClose:close,children:child},backdrop=>{
  assert.equal(backdrop.type,'div');assert.equal(backdrop.props.className,'modal-backdrop');
  assert.equal(typeof backdrop.props.onClick,'function');assert.notEqual(backdrop.props.onClick,close,'Backdrop delegates only a complete deliberate outside pointer gesture');
  const section=backdrop.props.children;
  assert.equal(section.type,'section');assert.equal(section.props.role,'dialog');
  assert.equal(section.props['aria-modal'],'true');assert.equal(section.props['aria-label'],'Import into BioLens');
  const [header,children,resize]=section.props.children;
  assert.equal(children,child);assert.equal(header.props.className,'panel-header');
  const [heading,button]=header.props.children;
  assert.equal(heading.props.children,'Import into BioLens');
  assert.equal(button.props['aria-label'],'Close dialog');assert.equal(button.props.onClick,close);
  assert.equal(resize.type,'test-resize');
  assert.deepEqual(resize.props,{label:'Import into BioLens',minWidth:280,horizontalAnchor:'center',verticalAnchor:'center'});
  });
});

test('production modal only stops inner propagation; close handlers preserve caller identity',async()=>{
  let stopped=0,closed=0;const close=()=>closed++;
  await mountedModal({title:'Annotations',onClose:close},backdrop=>{
  backdrop.props.children.props.onClick({stopPropagation(){stopped++;}});
  assert.equal(stopped,1);assert.equal(closed,0);
  backdrop.props.children.props.children[0].props.children[1].props.onClick();
  const outside={pointerId:1,button:0,isPrimary:true,target:backdrop,currentTarget:backdrop,detail:1};
  backdrop.props.onPointerDownCapture({...outside,target:backdrop.props.children});backdrop.props.onPointerUpCapture(outside);backdrop.props.onClick(outside);assert.equal(closed,1,'Inside-origin retargeted click must not dismiss');
  backdrop.props.onPointerDownCapture(outside);backdrop.props.onPointerUpCapture(outside);backdrop.props.onClick(outside);assert.equal(closed,2);
  });
});

test('production scene boundary preserves children and fallback recovery callback order',()=>{
  const calls=[],child={marker:'scene'};
  const boundary=new SceneBoundary({children:child,onFailure:()=>calls.push('failure'),onKeep:()=>calls.push('keep'),onRetry:()=>calls.push('retry')});
  assert.deepEqual(boundary.state,{error:false});assert.equal(boundary.render(),child);
  boundary.state=SceneBoundary.getDerivedStateFromError(new Error('test'));
  boundary.componentDidCatch();assert.deepEqual(calls,['failure']);
  const fallback=boundary.render();assert.equal(fallback.props.className,'scene-fallback');
  const recovery=fallback.props.children.find(node=>node?.type==='test-recovery');
  recovery.props.onKeep();
  boundary.setState=update=>{calls.push('clear-error');boundary.state={...boundary.state,...update};};
  fallback.props.children.find(node=>node?.type==='button').props.onClick();
  assert.deepEqual(calls,['failure','keep','clear-error','retry']);
  assert.equal(boundary.render(),child);
});

test('production scene boundary allows omitted optional failure and retry callbacks',()=>{
  const boundary=new SceneBoundary({children:'scene'});
  boundary.componentDidCatch();boundary.state={error:true};
  boundary.setState=update=>{boundary.state={...boundary.state,...update};};
  boundary.render().props.children.find(node=>node?.type==='button').props.onClick();
  assert.equal(boundary.render(),'scene');
});
