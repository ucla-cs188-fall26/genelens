import test from 'node:test';
import assert from 'node:assert/strict';
import {useWorkspaceCommands} from '../src/use-workspace-commands.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';

// Actual dialog/buttons/modal hooks and command authority; native output hosts
// do not emulate modal focus, details default actions or browser hit testing.
test('actual Menu common/destination buttons dispatch once through current command authority and deny retired clicks',async()=>{
 const calls=[],session={},props={actorId:'a',workspaceId:'w',sessionToken:session,verified:true,current:true,context:{canEdit:true},handlers:Object.fromEntries(['workspace.open','edit.dna','edit.undo','tracks.open','annotations.open','workspace.status','commands.open','settings.open','view.scene-controls','view.evidence-controls','account.open','share.open'].map(id=>[id,()=>calls.push(id)])),onClose:()=>calls.push('close')};
 let live;
 await mountedChrome('WorkspaceMenuDialog',props,async({all,render})=>{
  assert.equal(all.find(node=>node.props.role==='dialog').props['aria-label'],'Workspace menu');
  const common=all.find(node=>node.props['aria-label']==='Common workspace actions');assert.ok(common);
  const buttons=all.filter(node=>node.type==='button'&&typeof node.props['aria-disabled']==='boolean');assert.equal(buttons.length,12);
  for(const button of buttons){assert.equal(button.props['aria-disabled'],false);button.props.onClick();}
  assert.equal(calls.length,12);assert.equal(new Set(calls).size,12);
  const old=buttons.find(button=>chromeText(button)==='Edit DNA directly');assert.ok(old);
  // Real committed reader revocation, not a permissive fake invoke.
  live.current=false;old.props.onClick();assert.equal(calls.length,12);
  const next=await render({actorId:'b',sessionToken:{},current:true});old.props.onClick();assert.equal(calls.length,12,'old opaque-owner invocation is retired');
  assert.ok(next.some(node=>node.props['aria-label']==='Close dialog'));
 },{useProps:p=>{live=p;return {...p,commands:useWorkspaceCommands({...p,isCurrent:()=>p.current})};}});
});

test('actual Menu capture dismisses only a contained native disclosure and preserves IME',()=>mountedChrome('WorkspaceMenuDialog',{commands:{resolve:id=>({id,enabled:true,label:id}),invoke:()=>{}},onClose:()=>{}},({all})=>{
 const content=all.find(node=>node.props.className==='workspace-menu-content');let focused=0,prevented=0,stopped=0;
 const details={open:true,querySelector:()=>({focus(){focused++;}})},event={key:'Escape',target:{closest:()=>details},currentTarget:{contains:()=>true},preventDefault(){prevented++;},stopPropagation(){stopped++;}};
 content.props.onKeyDownCapture({...event,isComposing:true});assert.equal(details.open,true);
 content.props.onKeyDownCapture(event);assert.equal(details.open,false);assert.deepEqual([focused,prevented,stopped],[1,1,1]);
 details.open=true;content.props.onKeyDownCapture({...event,currentTarget:{contains:()=>false}});assert.equal(details.open,true);
}));
