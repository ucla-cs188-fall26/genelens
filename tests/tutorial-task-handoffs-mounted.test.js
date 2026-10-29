import test from 'node:test';
import assert from 'node:assert/strict';
import {ownedTutorialMounted} from './helpers/owned-tutorial-window-mounted.js';
import {resolveWorkspaceCommand,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
import {tutorialTaskCommands,isTutorialTaskCommand,tutorialNavigationText} from '../shared/tutorial-task-handoffs.js';
import {tutorialSteps,TUTORIAL_GOALS} from '../shared/adaptive-tutorial.js';
test('actual goal and selected-step search accepts original resolved command labels without invoking them',async()=>{
 const owner={},context={ownerToken:owner,canEdit:false,readOnly:true},calls=[],handlers={'settings.guides':()=>calls.push('guide')},commands={resolve:id=>resolveWorkspaceCommand(id,context,handlers),invoke:id=>{calls.push(id);return {executed:false};}};
 await ownedTutorialMounted(async f=>{
  await f.act(async()=>f.value.open());let search=f.nodes.find(node=>node.tagName==='INPUT'&&node.props.type==='search');await f.act(async()=>search.props.onChange({target:{value:'Guide settings'}}));
  const goal=f.find('LABEL','Prepare primers or guides');assert.ok(goal,'the exact linked command name must find its tutorial goal');const input=f.nodes.find(node=>node.parentElement===goal&&node.tagName==='INPUT');await f.act(async()=>input.props.onChange({target:{checked:true}}));
  await f.act(async()=>f.find('BUTTON','Preview setup').props.onClick());await f.act(async()=>f.find('BUTTON','Read guide without applying setup').props.onClick());search=f.nodes.find(node=>node.tagName==='INPUT'&&node.props.type==='search');await f.act(async()=>search.props.onChange({target:{value:'Guide settings'}}));assert.ok(f.find('BUTTON','Read step: Select the design target'));assert.deepEqual(calls,[],'search only resolves labels and never invokes a handoff, settings update or Run');
 },{withRoot:true,commands});
});

test('every original goal has actual registered non-submission destinations; platform/profile guidance is explicit',()=>{
 for(const goal of TUTORIAL_GOALS)for(const step of tutorialSteps({goals:[goal.id]}))for(const id of tutorialTaskCommands(step))assert.ok(resolveWorkspaceCommand(id),id);
 for(const id of ['annotate.highlight','workspace.new','models.run','settings.overlay.enabled','automatic.open'])assert.equal(isTutorialTaskCommand(id),false,id);
 assert.match(tutorialNavigationText('Scroll to zoom.',{profile:'trackpad'},'MacIntel'),/Two-finger scroll pans the view; pinch zooms/);
 assert.equal(tutorialNavigationText('hold Ctrl while choosing a record',{},'MacIntel'),'use Command-click while choosing a record');
});

test('actual searchable guide retains hidden selections and opens original pretrained destination once without applying setup',async()=>{
 const owner={},context={ownerToken:owner,canEdit:true},calls=[],handlers={'models.pretrained':()=>calls.push('pretrained')};
 const commands={resolve:id=>resolveWorkspaceCommand(id,context,handlers),invoke:id=>dispatchWorkspaceCommand(id,{readContext:()=>context,readHandlers:()=>handlers,expectedOwner:owner})};
 await ownedTutorialMounted(async f=>{
  const click=async label=>{const button=f.find('BUTTON',label);assert.ok(button,label);await f.act(async()=>button.props.onClick());};
  const changeGoal=async label=>{const parent=f.find('LABEL',label),input=f.nodes.find(node=>node.parentElement===parent&&node.tagName==='INPUT');assert.ok(input,label);await f.act(async()=>input.props.onChange({target:{checked:true}}));};
  await f.act(async()=>f.value.open());
  await changeGoal('Inspect proteins and structures');
  const search=f.nodes.find(node=>node.tagName==='INPUT'&&node.props.type==='search');
  await f.act(async()=>search.props.onChange({target:{value:'pretrained'}}));
  assert.equal(f.find('LABEL','Inspect proteins and structures'),undefined);
  await changeGoal('Use pretrained chat without training');
  await click('Preview setup');await click('Read guide without applying setup');
  const guideSearch=f.nodes.find(node=>node.tagName==='INPUT'&&node.props.type==='search');
  await f.act(async()=>guideSearch.props.onChange({target:{value:'pretrained'}}));
  await click('Read step: Find pretrained chat');
  const held=f.find('BUTTON','Use pretrained model').props.onClick;
  await f.act(async()=>{held();held();});
  assert.deepEqual(calls,['pretrained']);assert.equal(f.value.collapsed,true);
  await f.act(async()=>held());assert.deepEqual(calls,['pretrained']);
  await f.act(async()=>f.value.toggle());
  await click('Previous step');
  await f.act(async()=>held());assert.deepEqual(calls,['pretrained'],'held reading-location callback is retired');
 },{withRoot:true,commands,navigationPreferences:{profile:'trackpad'}});
});

test('task handoff retains current expanded guide on refusal and refuses modal, retired actor and closed callbacks',()=>ownedTutorialMounted(async f=>{
 let calls=0;await f.act(async()=>f.value.open());
 const first=f.value.handoff;
 await f.act(async()=>first(()=>{calls++;return {executed:false};}));assert.equal(f.value.collapsed,false);
 await f.act(async()=>first(()=>({executed:true,value:false})));assert.equal(f.value.collapsed,false,'original surface/producer refusal is not an accepted handoff');
 await f.render({modalOpen:true});await f.act(async()=>first(()=>{calls++;return {executed:true};}));assert.equal(calls,1);
 await f.render({modalOpen:false});const held=f.value.handoff;
 await f.act(async()=>f.value.close());await f.act(async()=>held(()=>{calls++;return {executed:true};}));assert.equal(calls,1);
 await f.act(async()=>f.value.open());const stale=f.value.handoff;await f.render({owner:{}});
 await f.act(async()=>stale(()=>{calls++;return {executed:true};}));assert.equal(calls,1);
}));
