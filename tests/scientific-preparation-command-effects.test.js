import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {tools} from '../shared/examples.js';
import {researchProjects} from '../shared/research-examples.js';
import {workspacePanelSurface} from '../shared/workspace-command-surfaces.js';

// Actual App task dispatch AND actual destination producers, rather than a
// stand-in panel opener that hides the original view/history side effects.
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),nodes=[];
function visit(node){if(!node||typeof node!=='object')return;if(node.type==='FunctionDeclaration'&&['activatePanel','showScientificTaskPanel','openPreparationPanel'].includes(node.id?.name)||node.type==='ForOfStatement'&&/setCommand(?:Design|Research)Kind/.test(source.slice(node.start,node.end)))nodes.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}
visit(parse(source,{sourceType:'module',plugins:['jsx']}));
const make=Function('options',`const {tools,researchProjects,workspacePanelSurface,ordinarySurfaces,retireScientificDestination,documentSubmissionRef,setModal,setPanel,setMenuOpen,setContextMenu,setDockOpen,setHistoryIndex,setPlaying,action,historyIndex,isCommandOwnerCurrent,scientificTaskOwner,scientificTaskPanelLatest,setScientificTaskPanel,authIdentity,commandSession,setCommandDesignKind,setCommandResearchKind}=options;${nodes.map(node=>node.type==='ForOfStatement'?'':source.slice(node.start,node.end)).join('\n')}const commandHandlers={};${nodes.filter(node=>node.type==='ForOfStatement').map(node=>source.slice(node.start,node.end)).join('\n')}return commandHandlers;`);
for(const historical of [false,true])test(`actual design/research task preparation preserves ${historical?'historical':'live'} document and camera without a workspace POST`,()=>{
 const writes=[],history=[],panels=[],kinds=[],session={},presentation={current:null};
 const handlers=make({tools,researchProjects,workspacePanelSurface,ordinarySurfaces:{activate:()=>true},retireScientificDestination(){},documentSubmissionRef:{current:null},setModal(){},setPanel:value=>panels.push(value),setMenuOpen(){},setContextMenu(){},setDockOpen(){},setHistoryIndex:value=>history.push(value),setPlaying(){},action:(...args)=>{writes.push(args);return Promise.resolve();},historyIndex:historical?3:null,isCommandOwnerCurrent:()=>true,scientificTaskOwner:{},scientificTaskPanelLatest:presentation,setScientificTaskPanel:value=>{presentation.current=value;},authIdentity:{current:session},commandSession:session,setCommandDesignKind:id=>kinds.push(id),setCommandResearchKind:id=>kinds.push(id)});
 for(const [id]of tools)handlers[`design.${id}`]();for(const [id]of researchProjects)handlers[`research.${id}`]();
 assert.equal(kinds.length,21);assert.equal(panels.length,21);assert.deepEqual(writes,[]);assert.deepEqual(history,[]);
 assert.equal(presentation.current.panel,'research');assert.equal(presentation.current.isCurrent(),true);
});
