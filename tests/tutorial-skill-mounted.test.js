// Mounted actual component callbacks and native-disclosure shape; not a claim
// of physical browser focus/keyboard verification. ALL UNRUN by author.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {tutorialSteps} from '../shared/adaptive-tutorial.js';
for(const level of ['beginner','intermediate','advanced'])test(`tutorial ${level}: optional detail and live announcement retain native controls without autofocus`,()=>mountedProviderUI('AdaptiveTutorial.jsx',{userId:'actor',initialProfile:{level,goals:['proteins'],layout:'keep'},onApply:()=>{throw Error('Reading must not apply');}}, {},async f=>{
 const button=name=>f.find(node=>node.type==='button'&&text(node)===name);
 await f.act(async()=>button('Preview setup').props.onClick());
 await f.act(async()=>button('Read guide without applying setup').props.onClick());
 const steps=tutorialSteps({level,goals:['proteins']}),target=steps.findIndex(item=>item.id==='proteins-1');
 assert.ok(target>=0);for(let index=0;index<target;index++)await f.act(async()=>button('Next step').props.onClick());
 const step=steps[target];
 const status=f.find(node=>node.props.role==='status'),details=f.find(node=>node.type==='details');
 if(level==='beginner'){assert.equal(details,undefined);assert.ok(text(status).includes(step.body));}
 else{assert.equal(details.props.open,level==='intermediate');assert.equal(details.props.key,`${level}:proteins-1`);assert.ok(text(status).includes(step.guidance.lead));assert.ok(text(details).includes(step.body));assert.equal(f.all(node=>node===details&&node.props.role==='status').length,0);assert.equal(f.find(node=>node.type==='summary').children[0],'Detailed explanation and safeguards (optional)');}
 assert.equal(f.all(node=>node.props.autoFocus||node.props.onFocus).length,0,'No new focus stealing handler');
 assert.ok(button('Previous step'));assert.ok(button('Replay guide'));
 if(level!=='beginner'){await f.act(async()=>button('Previous step').props.onClick());assert.equal(f.find(node=>node.type==='details'),undefined,'Disclosure retires on step change');}
}));
