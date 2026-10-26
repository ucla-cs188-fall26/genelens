import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {useMemo,useRef,useState,act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {useWorkspaceSurfaces} from '../src/use-workspace-surfaces.js';
import {workspacePanelSurface} from '../shared/workspace-command-surfaces.js';
const {parse}=createRequire(import.meta.url)('@babel/parser'),source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),app=ast.program.body.find(node=>node.type==='ExportDefaultDeclaration').declaration;
const expression=name=>{const row=app.body.body.filter(node=>node.type==='VariableDeclaration').flatMap(node=>node.declarations).find(row=>row.id.name===name);return source.slice(row.init.start,row.init.end);};
let inspector;
function walk(node){if(!node||typeof node!=='object')return;if(node.type==='JSXOpeningElement'&&node.name.name==='WorkspaceInspector')inspector=node;for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}
walk(app);
const callback=inspector.attributes.find(item=>item.name?.name==='onHistory').value.expression,callbackSource=source.slice(callback.start,callback.end),functions=app.body.body.filter(node=>node.type==='FunctionDeclaration'&&['activatePanel','showHistoryFilterPanel','retireScientificDestination','retireSettingsDestination'].includes(node.id.name)).map(node=>source.slice(node.start,node.end)).join('\n');
for(const layout of ['studio','immersive'])for(const replay of [true,false])test(`actual Inspector History click uses canonical ${layout} ${replay?'replay':'live'} route`,async()=>{
 const session={phase:'verified',userId:'actor'},authIdentity={current:session},statusIdentity={current:{userId:'actor'}},workRef={current:{id:'work'}},loadGeneration={current:1},committedDraftAcceptance={current:{historyIndex:replay?2:null}},ledger=[];let latest;
 await mountedChrome('WorkspaceInspector',{open:true,isLive:!replay,width:300,selected:null,decode:x=>x,annotationLibrary:[],sequenceLength:10,gcContent:0,annotationCount:0,user:{id:'actor',name:'Actor',color:'#123456'},peers:[]},async({env})=>{
  const button=env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node).includes('Explore version history'));assert.ok(button);assert.equal(latest.shownPanel,'explore');await act(async()=>button.props.onClick());assert.equal(latest.shownPanel,'history');assert.equal(latest.historyVisible,true);assert.equal(latest.historyIndex,replay?2:null);assert.deepEqual(ledger,replay?[]:[['view',{panel:'history'},true]]);
 },{useProps:props=>{
  const owner=useMemo(()=>({}),[]),[panel,setPanel]=useState('explore'),[historyPresentation,setHistoryPresentation]=useState(null),[scientificTaskPanel,setScientificTaskPanel]=useState(null),[menu,setMenuOpen]=useState(false),[context,setContextMenu]=useState(null),[request,setSettingsDestinationRequest]=useState(null),[scientific,setScientificDestinationRequest]=useState(null),[modal,setModal]=useState(null),[historyIndex,setHistoryIndex]=useState(replay?2:null),[playing,setPlaying]=useState(false),[dock,setDockOpen]=useState(false);
  const env={authIdentity,statusIdentity,workRef,loadGeneration,committedDraftAcceptance,historyIndex,commandActor:'actor',commandWorkspace:'work',commandGeneration:1,historyPresentation,historyPresentationOwner:owner,scientificTaskPanel,scientificTaskOwner:owner,panel,state:{view:{panel:'explore'}},surfaceSession:session,surfaceActor:'actor',surfaceWorkspace:'work',surfaceGeneration:1,setPanel,setMenuOpen,setContextMenu,setHistoryPresentation,setScientificTaskPanel,setSettingsDestinationRequest,setScientificDestinationRequest,setModal,setHistoryIndex,setPlaying,setDockOpen,workspacePanelSurface,documentSubmissionRef:useRef(null),historyFilterIntent:useRef({}),scientificDestinationEpoch:useRef(0),scientificDestinationLatest:useRef(null),settingsDestinationLatest:useRef(null),scientificTaskPanelLatest:useRef(null),action:(...args)=>{ledger.push(args);return Promise.resolve();}};
  const current=Function(...Object.keys(env),'return '+expression('isCommandOwnerCurrent'))(...Object.values(env));const shownPanel=Function(...Object.keys(env),'return '+expression('shownPanel'))(...Object.values(env));
  const ordinarySurfaces=useWorkspaceSurfaces({owner,layout,modal,toolKey:shownPanel,openStates:{inspector:true,history:shownPanel==='history'},isCurrent:current,runLocalPresentation:callback=>callback()});
  const bound={...env,ordinarySurfaces,isCommandOwnerCurrent:current};const onHistory=Function(...Object.keys(bound),functions+'\nreturn '+callbackSource)(...Object.values(bound));latest={shownPanel,historyVisible:ordinarySurfaces.visible('history',shownPanel==='history'),historyIndex};return {...props,onHistory};
 }});
});
