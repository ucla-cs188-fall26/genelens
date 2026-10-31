import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';

const require=createRequire(import.meta.url);
async function loadProduction(name,substitution){
  const source=await readFile(new URL(`../src/${name}.jsx`,import.meta.url),'utf8');
  const {code}=await transform(source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`).replace(...substitution).replace(/from (['"])(\.\.?\/[^'"]+)\1/g,(_match,_quote,path)=>`from ${JSON.stringify(new URL(path,new URL(`../src/${name}.jsx`,import.meta.url)).href)}`),{loader:'jsx',format:'esm'});
  return (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
}
const TutorialWindow=await loadProduction('TutorialWindow',["import AdaptiveTutorial from './AdaptiveTutorial.jsx';",'const AdaptiveTutorial="test-adaptive-tutorial";']);
const Modebar=await loadProduction('WorkspaceModebar',["import { Dna } from 'lucide-react';",'const Dna="test-dna";']);

test('production tutorial retains content identity and mounting while minimized or modal-overlapped',()=>{
  const close=()=>{},toggle=()=>{},apply=()=>{};
  for(const collapsed of [false,true])for(const modalOpen of [null,'annotations']){
    const tree=TutorialWindow({userId:'u',currentLayout:'immersive',collapsed,modalOpen,onClose:close,onToggle:toggle,onApply:apply});
    assert.equal(tree.type,'aside');assert.equal(tree.props.className,'tutorial-window');assert.equal(tree.props['aria-label'],'Tutorial window');
    assert.equal(tree.props.inert,modalOpen?true:undefined);assert.equal(tree.props['aria-hidden'],modalOpen?true:undefined);
    const [header,content]=tree.props.children;
    assert.equal(header.type,'header');assert.equal(content.type,'div');assert.equal(content.props.id,'biolens-tutorial-content');assert.equal(content.props.hidden,collapsed);
    const [,collapseButton,closeButton]=header.props.children;
    assert.equal(collapseButton.props['aria-controls'],content.props.id);assert.equal(collapseButton.props['aria-expanded'],!collapsed);
    assert.equal(collapseButton.props.children,collapsed?'Expand tutorial':'Minimize tutorial');assert.equal(collapseButton.props.onClick,toggle);
    assert.equal(closeButton.props['aria-label'],'Close tutorial window');assert.equal(closeButton.props.onClick,close);
    const guide=content.props.children;
    assert.equal(guide.type,'test-adaptive-tutorial');assert.equal(guide.key,'u');
    assert.deepEqual(guide.props,{userId:'u',currentLayout:'immersive',onApply:apply,onClose:close,commands:null,navigationPreferences:undefined});
  }
});

test('production modebar preserves exact nav ancestry, item keys and panel callbacks',()=>{
  const entries=[['explore','test-layout','Explore genome'],['edit','test-editor','Edit sequence'],['analysis','test-analysis','Analysis']],calls=[];
  const tree=Modebar({nav:entries,shownPanel:'edit',projectName:'Working copy',onActivatePanel:id=>calls.push(id)});
  assert.equal(tree.type,'div');assert.equal(tree.props.className,'studio-modebar');
  const visibleChildren=tree.props.children.filter(Boolean),[session,nav,project]=visibleChildren;
  assert.deepEqual(visibleChildren.map(node=>node.type),['span','nav','span']);
  assert.equal(session.props.className,'studio-session-label');assert.equal(session.props.children[0].type,'test-dna');
  assert.equal(project.props.className,'studio-project-name');assert.equal(project.props.children,'Working copy');
  assert.equal(nav.props['aria-label'],'Workspace modes');assert.equal(nav.props.className,'studio-workspaces');
  for(const [index,button] of nav.props.children.entries()){
    assert.equal(button.key,entries[index][0]);assert.equal(button.props['aria-label'],entries[index][2]);
    assert.equal(button.props.className,index===1?'active':'');
    assert.equal(button.props.children[0].type,entries[index][1]);assert.equal(button.props.children[0].props.size,13);
    button.props.onClick();
  }
  assert.deepEqual(calls,entries.map(entry=>entry[0]));
});

test('production modebar focus scroll uses the nav parent strip and exact signed overflow',()=>{
  const handler=Modebar({nav:[],shownPanel:'explore',projectName:'P',onActivatePanel(){}}).props.children.find(node=>node?.type==='nav').props.onFocusCapture;
  for(const [target,expected] of [[null,40],[{left:5,right:25},35],[{left:80,right:115},55],[{left:20,right:80},40]]){
    const strip={scrollLeft:40,getBoundingClientRect:()=>({left:10,right:100})};
    const button=target?{getBoundingClientRect:()=>target}:null;
    handler({target:{closest:selector=>{assert.equal(selector,'button');return button;}},currentTarget:{parentElement:strip}});
    assert.equal(strip.scrollLeft,expected);
  }
});

test('App retains guide mount/focus policy and placement under existing context/root captures',async()=>{
  const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
  assert.match(source,/tutorialOpen&&user\?\.id&&work&&<TutorialWindow userId=\{user\.id\}/);
  assert.match(source,/onToggle=\{ownedTutorial\.toggle\} onClose=\{ownedTutorial\.close\} focusRef=\{ownedTutorial\.focusRef\} surfaceRef=\{ownedTutorial\.surfaceRef\} onApply=\{applyTutorialSetup\}/);
  assert.match(source,/function openTutorial\(\)\{return ownedTutorial\.open\(\);\}/);
  assert.ok(!source.includes("document.querySelector('.tutorial-window > header button')"),'guide focus uses the owned literal ref, not a queued global lookup');
  const modebar=source.indexOf('<WorkspaceModebar '),tutorial=source.indexOf('<TutorialWindow ');
  assert.ok(source.indexOf('<WindowArrangementContext.Provider')<modebar);
  assert.ok(source.lastIndexOf('</header>',modebar)<modebar&&modebar<source.indexOf('<div className="app-body">',modebar));
  assert.ok(source.indexOf('<StudioContextMenu ')<tutorial&&tutorial<source.indexOf("{modal === 'commands'"));
});

test('actual App Models family has the same visible and accessible modebar name and retains internal training activation',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),{parse}=require('@babel/parser');let entries;
 function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name==='nav'&&node.init?.type==='ArrayExpression')entries=node.init.elements.map(row=>row.elements.map(value=>value.type==='StringLiteral'?value.value:value.name));for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}
 visit(parse(source,{sourceType:'module',plugins:['jsx']}));assert.ok(entries);const training=entries.find(row=>row[0]==='training');assert.equal(training[2],'Models');
 const calls=[],tree=Modebar({nav:[[training[0],'test-models-icon',training[2]]],shownPanel:'training',projectName:'P',onActivatePanel:id=>calls.push(id)}),button=tree.props.children.find(node=>node?.type==='nav').props.children[0];
 assert.equal(button.props['aria-label'],'Models');assert.equal(button.props.children[1].props.children,'Models');assert.equal(button.props.className,'active');button.props.onClick();assert.deepEqual(calls,['training']);
});
