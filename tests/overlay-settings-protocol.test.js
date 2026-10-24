import test from 'node:test';
import assert from 'node:assert/strict';
import {overlaySettingsId,parseOverlaySettingsId,overlaySettingsSnapshot,currentOverlayTarget} from '../shared/overlay-settings.js';
import {searchWorkspaceCommands,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
const track=(id='SIMULATED-source')=>({id,label:'SIMULATED bounded signal',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED-provider',sourceTrack:'SIMULATED-provider',hubUrl:null,sourceVersion:'SIMULATED-v1',kind:'signal'});
const claim=(state,workspaceId='SIMULATED-work')=>({workspaceId,state,isCurrent:()=>true});
test('strict bounded overlay protocol rejects malformed, noncanonical and forged tuples without trusting JSON authority',()=>{
 const state={overlays:{genes:true},tracks:[]},catalog=claim(state),id=overlaySettingsSnapshot(catalog.workspaceId,state).rows[0].id;
 assert.equal(parseOverlaySettingsId(id).key,'genes');assert.equal(overlaySettingsId(catalog.workspaceId,'genes',['category','genes']),id);
 for(const value of [id.replace('%5B','%5b'),id+'x','settings.layers.overlay:%ZZ',overlaySettingsId('x'.repeat(257),'genes',['category','genes']),'settings.layers.overlay:'+encodeURIComponent(JSON.stringify(['SIMULATED-work','genes',['ucsc',{label:'invented'},null]]))])assert.equal(parseOverlaySettingsId(value),null);
 assert.equal(currentOverlayTarget(id,{...catalog,isCurrent:()=>false}),null);assert.equal(currentOverlayTarget(id,{...catalog,workspaceId:'foreign'}),null);
});
test('metadata extraction never reads features and handles malformed primitive metadata without serializing scientific bodies',()=>{
 let reads=0;const source=track();Object.defineProperty(source,'features',{get(){reads++;throw Error('Scientific data must not be inspected for a toggle destination');}});
 const state={overlays:{[source.id]:true,unknown:false},tracks:[source]},snapshot=overlaySettingsSnapshot('SIMULATED-work',state);assert.equal(reads,0);assert.equal(snapshot.rows[0].role[0],'ucsc');assert.equal(snapshot.rows[1].role[0],'unresolved');assert.match(snapshot.rows[1].label,/source unavailable/);
 source.sourceVersion=1n;const malformed=overlaySettingsSnapshot('SIMULATED-work',state);assert.equal(malformed.rows[0].id,null);assert.match(malformed.rows[0].unavailableReason,/malformed|bounded/);assert.equal(reads,0);
});
test('duplicate canonical IDs expose unavailable route rather than choosing first same-name source',()=>{
 const one=track(),two={...track(),sourceVersion:'other'},state={overlays:{[one.id]:true},tracks:[one,two]},catalog=claim(state),row=overlaySettingsSnapshot(catalog.workspaceId,state).rows[0];
 const result=searchWorkspaceCommands('SIMULATED-source',{overlaySettingsCatalog:catalog},{'settings.layers.overlay':()=>{throw Error('Ambiguity must not invoke');}});assert.equal(result.length,1);assert.equal(result[0].enabled,false);assert.match(result[0].disabledReason,/Multiple|ambiguous/);assert.equal(currentOverlayTarget(row.id,catalog),null);
});
test('registry revalidates committed owner and current exact membership before generic arrival, never toggling on search',()=>{
 const source=track(),state={overlays:{[source.id]:true},tracks:[source]},catalog=claim(state),row=overlaySettingsSnapshot(catalog.workspaceId,state).rows[0],owner={},calls=[],handlers={'settings.layers.overlay':metadata=>calls.push(metadata.command.id)},readContext=()=>({ownerToken:owner,overlaySettingsCatalog:catalog});
 assert.equal(searchWorkspaceCommands('SIMULATED-source',readContext(),handlers).length,1);assert.deepEqual(calls,[]);
 assert.equal(dispatchWorkspaceCommand(row.id,{readContext,readHandlers:()=>handlers,expectedOwner:{}}).executed,false);assert.deepEqual(calls,[]);
 assert.equal(dispatchWorkspaceCommand(row.id,{readContext,readHandlers:()=>handlers,expectedOwner:owner}).executed,true);assert.deepEqual(calls,[row.id]);assert.equal(state.overlays[source.id],true);
 delete state.overlays[source.id];assert.equal(dispatchWorkspaceCommand(row.id,{readContext,readHandlers:()=>handlers,expectedOwner:owner}).executed,false);assert.deepEqual(calls,[row.id]);
});
test('actual palette bounds45 matching saved overlays at40 and qualifies them separately from profiles',async()=>{
 const tracks=Array.from({length:45},(_,index)=>track('SIMULATED-source-'+index)),state={overlays:Object.fromEntries(tracks.map(row=>[row.id,true])),tracks},catalog=claim(state),handlers={'settings.layers.overlay':()=>{throw Error('Rendering cannot invoke');}},results=searchWorkspaceCommands('SIMULATED bounded signal',{overlaySettingsCatalog:catalog},handlers);
 assert.equal(results.length,40);assert.deepEqual(results.overlaySummary,{matching:45,shown:40});assert.deepEqual(results.profileSummary,{matching:0,shown:0});
 const precise=searchWorkspaceCommands('SIMULATED-source-44',{overlaySettingsCatalog:catalog},handlers);assert.equal(precise.length,1);assert.ok(precise[0].sourcePresentation.fields.some(field=>field.label==='Source ID'&&field.value==='SIMULATED-source-44'));
 await mountedChrome('CommandPaletteDialog',{initialQuery:'SIMULATED bounded signal',context:{ownerToken:{},overlaySettingsCatalog:catalog},handlers},({all})=>{assert.equal(all.filter(row=>row.type==='button'&&row.props['aria-label']?.startsWith('Overlay ')).length,40);assert.match(chromeText(all.find(row=>row.props.role==='status')),/Showing 40 of 45 matching saved overlay destinations/);});
});
