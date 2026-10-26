import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createModalSession} from '../shared/modal-session.js';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {workspaceHasMember} from '../shared/workspace-membership.js';
const require=createRequire(import.meta.url),app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),css=await readFile(new URL('../src/v4.css',import.meta.url),'utf8');
function menuCallback(name,environment){
 const ast=require('@babel/parser').parse(app,{sourceType:'module',plugins:['jsx']});let callbacks;
 function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name==='menuCallbacks')callbacks=node.init;for(const value of Object.values(node))if(value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}visit(ast);
 const property=callbacks.properties.find(node=>node.key.name===name);assert.ok(property,`actual shared menu callback ${name}`);
 return Function(...Object.keys(environment),`return (${app.slice(property.value.start,property.value.end)});`)(...Object.values(environment));
}
async function component(file,replace){let source=await readFile(new URL('../src/'+file,import.meta.url),'utf8');source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`);for(const [from,to] of replace)source=source.replace(from,to);const {code}=await transform(source,{loader:'jsx',format:'esm'});return (await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;}
const Modebar=await component('WorkspaceModebar.jsx',[["import { Dna } from 'lucide-react';",'const Dna="test-dna";']]);
const nodes=node=>!node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(nodes)],text=node=>node==null||typeof node==='boolean'?'':typeof node!=='object'?String(node):[node.props?.children].flat(Infinity).map(text).join('');

test('first-use entry is compact in existing modebar and only deliberate activation opens guidance',()=>{
 const calls=[],props={nav:[],shownPanel:'explore',projectName:'P',onActivatePanel(){},onHints:()=>calls.push('open')},tree=Modebar({...props,showHints:true}),all=nodes(tree),entry=all.find(node=>node.props?.className==='first-use-hints'),button=nodes(entry).find(node=>node.type==='button');assert.ok(entry);assert.equal(text(button),'Workspace hints');assert.equal(button.props['aria-haspopup'],'dialog');assert.ok(all.every(node=>node.props.autoFocus===undefined));assert.deepEqual(calls,[]);button.props.onClick();assert.deepEqual(calls,['open']);assert.equal(nodes(Modebar({...props,showHints:false})).some(node=>node.props?.className==='first-use-hints'),false);assert.doesNotMatch(app,/className="first-use-hints"/);assert.match(app,/showHints=\{hintOpen&&!toolOpen\}/);assert.match(css,/\.studio-modebar > \.first-use-hints \{[^}]*position:static/);
});

test('canonical deliberate guidance retains current truthful text, scrollable keyboard region and separate Got it',()=>{
 const calls=[];return mountedChrome('NavigationHintsDialog',{mode:'orbit',level:'genome',onClose:()=>calls.push('close'),onDismiss:()=>calls.push('dismiss')},async({env})=>{
  const all=env.nativeNodes(),body=all.find(node=>node.props.className==='first-use-hints-text'),button=all.find(node=>node.tag==='button'&&chromeText(node)==='Got it');assert.equal(all.find(node=>node.props.role==='dialog').props['aria-label'],'Navigation and editing hints');assert.equal(body.props.tabIndex,0);assert.match(chromeText(body),/With a mouse, drag empty space to rotate/);assert.match(chromeText(body),/After closing this dialog, with workspace focus: F frames the selection/);assert.doesNotMatch(chromeText(body),/Click a base or boundary to type/);assert.ok(all.every(node=>node.props.autoFocus===undefined));assert.deepEqual(calls,[]);await act(async()=>button.props.onClick());await act(async()=>all.find(node=>node.props['aria-label']==='Close dialog').props.onClick());assert.deepEqual(calls,['dismiss','close']);
  assert.match(css,/\.modal > \.first-use-hints-text \{[^}]*max-height:min\(160px,25dvh\)[^}]*overflow:auto/);assert.match(css,/\.first-use-hints-text ~ button \{ min-height:44px/);
 });
});

test('App keeps dismissal preference and no default modal while explicit Help reopens the same canonical dialog',async()=>{
 const ast=require('@babel/parser').parse(app,{sourceType:'module',plugins:['jsx']});let scope;const callbacks=[];function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name==='hintsScope')scope=node;if(node.type==='FunctionDeclaration'&&['closeNavigationHints','dismissNavigationHints'].includes(node.id?.name))callbacks.push(node);for(const value of Object.values(node))if(value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}visit(ast);assert.ok(scope);assert.equal(callbacks.length,2);
 const bind=Function('env','with(env){const hintsScope='+app.slice(scope.init.start,scope.init.end)+';'+callbacks.map(node=>app.slice(node.start,node.end)).join('\n')+';return {onClose:closeNavigationHints,onDismiss:dismissNavigationHints};}'),calls=[],saved=new Map(),session=createModalSession('source'),identity={phase:'verified',userId:'actor'},work={id:'source',owner:'actor',members:['actor'],revision:0,events:[],state:{genome:'custom',chrom:'chr',start:0,sequence:'AC',reference:'AC'}},owner={};
 const environment={hintsOpening:session.capture(),hintsOwner:owner,committedHintsOwner:{current:owner},authIdentity:{current:identity},commandSession:identity,commandActor:'actor',workRef:{current:work},workspaceHasMember,settingsSourceGuard:createSettingsSourceGuard(work),isCommandOwnerCurrent:()=>work.id==='source'&&identity.phase==='verified',isCurrentModalSession:token=>session.isCurrent(token),setHintOpen:value=>calls.push(value),setModal:value=>{session.intent();calls.push(value);},setNotice:value=>calls.push(value),localStorage:{setItem:(key,value)=>saved.set(key,value)}};
 const tree=bind(environment);assert.deepEqual(calls,[]);tree.onClose();assert.deepEqual(calls,[null]);tree.onDismiss();assert.deepEqual(calls,[null],'retired opening cannot dismiss a newer modal');
 const reopen=[];menuCallback('onHints',{setHintOpen:value=>reopen.push(['hint',value]),setModal:value=>{session.intent();reopen.push(['modal',value]);}})();assert.deepEqual(reopen,[['hint',true],['modal','workspace-hints']]);environment.hintsOpening=session.capture();bind(environment).onDismiss();assert.deepEqual(calls,[null,false,null]);assert.equal(saved.get('biolens:hints-dismissed'),'1');assert.match(app,/modal === 'workspace-hints' && <NavigationHintsDialog/);assert.match(app,/const toolOpen = \["alphafold", "research", "training", "analysis"\]\.includes\(shownPanel\)/);
});
