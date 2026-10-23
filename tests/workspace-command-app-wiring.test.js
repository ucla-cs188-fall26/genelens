import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createWorkspaceMenuCommandHandlers,bindWorkspaceMenuCommands} from '../shared/workspace-menu-commands.js';
import {dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),declarations=new Map(),elements=[];
function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.type==='Identifier')declarations.set(node.id.name,node);if(node.type==='JSXOpeningElement')elements.push(node);for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}visit(ast);
test('actual App menu and palette share the committed adapter and its owner checks',()=>{
 const commands=declarations.get('workspaceCommands');assert.equal(commands.init.callee.name,'useWorkspaceCommands');assert.ok(commands.start<source.indexOf('  if (!work)'),'hook is unconditional across boot');
 const menu=elements.find(node=>node.name.name==='WorkspaceMenubar'),palette=elements.find(node=>node.name.name==='CommandPaletteDialog');
 assert.ok(menu.attributes.some(node=>node.type==='JSXSpreadAttribute'&&node.argument.name==='boundMenuCommands'));
 for(const [prop,member]of [['resolveCommand','resolve'],['readCommand','readCommand']]){const expression=menu.attributes.find(node=>node.name?.name===prop).value.expression;assert.equal(expression.object.name,'workspaceCommands');assert.equal(expression.property.name,member);}
 const bindings=Object.fromEntries(palette.attributes.filter(node=>node.type==='JSXAttribute'&&node.value?.expression?.type==='MemberExpression').map(node=>[node.name.name,node.value.expression]));
 for(const name of ['context','handlers','readContext','readHandlers']){assert.equal(bindings[name].object.name,'workspaceCommands');assert.equal(bindings[name].property.name,name);}
 const bound=declarations.get('boundMenuCommands').init;assert.equal(bound.callee.name,'bindWorkspaceMenuCommands');assert.equal(bound.arguments[0].object.name,'workspaceCommands');assert.equal(bound.arguments[0].property.name,'invoke');
});
test('actual menu callback object preserves exact shared destinations and conventional presentation never writes a document view',()=>{
 const calls=[],callbacksNode=declarations.get('menuCallbacks').init,callbackSource=source.slice(callbacksNode.start,callbacksNode.end);
 const environment=new Proxy({},{has:()=>true,get:(_target,name)=>name===Symbol.unscopables?undefined:(...args)=>calls.push([name,...args])});
 const callbacks=Function('environment',`with(environment){return (${callbackSource});}`)(environment),handlers=createWorkspaceMenuCommandHandlers(callbacks);assert.deepEqual(calls,[]);
 const context={ownerToken:{},canEdit:true},invoke=(id,...args)=>dispatchWorkspaceCommand(id,{args,expectedOwner:context.ownerToken,readContext:()=>context,readHandlers:()=>handlers}),menu=bindWorkspaceMenuCommands(invoke);
 menu.onFrame();invoke('view.frame');assert.deepEqual(calls,[['frameOpenedDNA'],['frameOpenedDNA']]);calls.length=0;
 menu.onUndo(false);invoke('edit.redo');assert.deepEqual(calls,[['undo',false],['undo',true]]);calls.length=0;
 menu.onActivatePanel('analysis');invoke('protein.open');assert.deepEqual(calls,[['activatePanel','analysis'],['activatePanel','alphafold']]);calls.length=0;
 menu.onConventional();assert.deepEqual(calls,[['setDockOpen',true],['setPresentation',{tracksOpen:true}]]);
 calls.length=0;menu.onImmersive();assert.deepEqual(calls,[['resetArrangement','immersive']],'reset routes only to the named local API, never a shared view event');
});

test('actual local reset callback reports blocked and stale-session outcomes without switching layouts',()=>{
 const property=declarations.get('menuCallbacks').init.properties.find(node=>node.key.name==='onImmersive');assert.ok(property);
 for(const outcome of [true,false,new Error('Finish the active gesture')]){
  const calls=[],reset=Function('resetArrangement','setNotice',`return (${source.slice(property.value.start,property.value.end)});`)(name=>{calls.push(['reset',name]);if(outcome instanceof Error)throw outcome;return outcome;},message=>calls.push(['notice',message]));
  reset();assert.deepEqual(calls,outcome===true?[['reset','immersive']]:[['reset','immersive'],['notice',outcome===false?'The local arrangement could not be reset in this session.':outcome.message]]);
 }
});

test('actual Activity callback only opens its workspace destination and the surface receives live scope authority',()=>{
 const callback=declarations.get('menuCallbacks').init.properties.find(node=>node.key.name==='onActivity');
 assert.ok(callback,'App must wire the existing Activity registry command');
 const calls=[],open=Function('setModal',`return (${source.slice(callback.value.start,callback.value.end)});`)(value=>calls.push(value));
 open();assert.deepEqual(calls,['activity']);
 const surface=elements.find(node=>node.name.name==='WorkspaceActivityDialog');assert.ok(surface);
 const binding=name=>surface.attributes.find(node=>node.name?.name===name)?.value?.expression;
 assert.equal(binding('workspaceId').object.name,'work');assert.equal(binding('workspaceId').property.name,'id');
 assert.equal(binding('actorId').object.name,'user');assert.equal(binding('actorId').property.name,'id');
 assert.equal(binding('scopeOwner').name,'settingsSourceOwner');assert.equal(binding('sessionToken').name,'commandSession');
 assert.equal(binding('isCurrent').name,'isActivityOwnerCurrent');
 const guard=declarations.get('isActivityOwnerCurrent').init;
 const session={},authIdentity={current:session},workRef={current:{}};let commandCurrent=true,sourceCurrent=true;
 const current=Function('authIdentity','commandSession','isCommandOwnerCurrent','settingsSourceGuard','workRef',`return (${source.slice(guard.start,guard.end)});`)(authIdentity,session,()=>commandCurrent,()=>sourceCurrent,workRef);
 assert.equal(current(),true);authIdentity.current={};assert.equal(current(),false);
 authIdentity.current=session;sourceCurrent=false;assert.equal(current(),false);
 sourceCurrent=true;commandCurrent=false;assert.equal(current(),false);
});

test('actual App owns cancellation across modal openings and supplies live canonical auth/history readers',()=>{
 const hook=declarations.get('activityCancellation');assert.ok(hook,'controller must live in App, not in a disposable modal');
 assert.equal(hook.init.callee.name,'useWorkspaceActivityCancellation');assert.ok(hook.start<source.indexOf('  if (!work)'));
 const properties=hook.init.arguments[0].properties,property=name=>properties.find(node=>node.key.name===name)?.value;
 assert.equal(property('scopeOwner').name,'settingsSourceOwner');assert.equal(property('sessionToken').name,'commandSession');
 assert.equal(property('isCurrent').name,'isActivityOwnerCurrent');
 const read=property('readCurrent'),workRef={current:{id:'canonical'}},statusIdentity={current:{userId:'actor'}},authIdentity={current:{phase:'verified'}},committedDraftAcceptance={current:{historyIndex:null}};
 const readCurrent=Function('workRef','statusIdentity','authIdentity','committedDraftAcceptance',`return (${source.slice(read.start,read.end)});`)(workRef,statusIdentity,authIdentity,committedDraftAcceptance);
 assert.deepEqual(readCurrent(),{work:workRef.current,actorId:'actor',sessionToken:authIdentity.current,authPhase:'verified',historyIndex:null});
 authIdentity.current={phase:'unknown'};workRef.current={id:'replacement'};statusIdentity.current={userId:null};committedDraftAcceptance.current={historyIndex:2};
 assert.deepEqual(readCurrent(),{work:workRef.current,actorId:null,sessionToken:authIdentity.current,authPhase:'unknown',historyIndex:2});
 const surface=elements.find(node=>node.name.name==='WorkspaceActivityDialog');
 assert.equal(surface.attributes.find(node=>node.name?.name==='cancellation')?.value?.expression?.name,'activityCancellation');
});
