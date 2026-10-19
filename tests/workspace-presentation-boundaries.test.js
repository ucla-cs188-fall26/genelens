import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';

const require=createRequire(import.meta.url);
async function loadProduction(name,substitutions){
  let source=await readFile(new URL(`../src/${name}.jsx`,import.meta.url),'utf8');
  source=source.replace('from "react"',`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`);
  for(const [before,after] of substitutions)source=source.replace(before,after);
  const {code}=await transform(source,{loader:'jsx',format:'esm'});
  return (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
}
const Modal=await loadProduction('WorkspaceModal',[
  ['import { X } from "lucide-react";','const X="test-icon";'],
  ["import WindowResize from './PersistedWindowResize.jsx';",'const WindowResize="test-resize";'],
]);
const SceneBoundary=await loadProduction('SceneBoundary',[
  ["import GraphicsRecoveryNotice from './GraphicsRecoveryNotice.jsx';",'const GraphicsRecoveryNotice="test-recovery";'],
]);

test('production modal keeps dialog DOM, children and resize contract unchanged',()=>{
  const child={marker:'unchanged-child'},close=()=>{};
  const backdrop=Modal({title:'Import into BioLens',onClose:close,children:child});
  assert.equal(backdrop.type,'div');assert.equal(backdrop.props.className,'modal-backdrop');
  assert.equal(backdrop.props.onClick,close);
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

test('production modal only stops inner propagation; close handlers preserve caller identity',()=>{
  let stopped=0,closed=0;const close=()=>closed++;
  const backdrop=Modal({title:'Annotations',onClose:close});
  backdrop.props.children.props.onClick({stopPropagation(){stopped++;}});
  assert.equal(stopped,1);assert.equal(closed,0);
  backdrop.props.children.props.children[0].props.children[1].props.onClick();
  backdrop.props.onClick();assert.equal(closed,2);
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
