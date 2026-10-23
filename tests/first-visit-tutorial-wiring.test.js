import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {mayOfferTutorial,normalizeTutorialProfile,tutorialStorageKey} from '../shared/adaptive-tutorial.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
function walk(value,visit){if(!value||typeof value!=='object')return;visit(value);for(const [key,item]of Object.entries(value))if(key!=='loc'&&key!=='tokens'){if(Array.isArray(item))for(const child of item)walk(child,visit);else if(item&&typeof item==='object')walk(item,visit);}}

test('verified createdGuest remains the actual new-session source, never inferred from a missing profile',async()=>{
 const source=await readFile(new URL('../src/workspace-auth-transitions.js',import.meta.url),'utf8');
 assert.match(source,/setUser\(me\?\{\.\.\.me,newSession:result\.createdGuest\}:null\)/);
 assert.match(source,/setAuthPhase\('verified'\)/);
});

test('existing tutorial offer policy denies existing users, profiles and every active ownership barrier',()=>{
 assert.equal(mayOfferTutorial({existingUser:false}),true);
 assert.equal(mayOfferTutorial(),false);
 for(const input of [{existingUser:true},{profile:normalizeTutorialProfile({status:'skipped'})},{profile:normalizeTutorialProfile({status:'completed'})},{profile:normalizeTutorialProfile({status:'started',goals:['edit']})},{inputActive:true},{gestureActive:true},{composing:true},{dialogOpen:true}])assert.equal(mayOfferTutorial({existingUser:false,...input}),false);
 assert.notEqual(tutorialStorageKey('actor-a'),tutorialStorageKey('actor-b'));
});

test('actual App provides the optional first-visit invitation using verified identity and existing tutorial opener',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 const ast=parse(source,{sourceType:'module',plugins:['jsx']});let invitation;
 walk(ast,node=>{if(node.type==='JSXOpeningElement'&&node.name.type==='JSXIdentifier'&&node.name.name==='FirstVisitTutorialInvitation')invitation=node;});
 assert.ok(invitation,'M06 actual App has a quiet optional first-visit invitation (source wiring only, not mounted/native proof)');
 const attributes=new Map(invitation.attributes.filter(item=>item.type==='JSXAttribute').map(item=>[item.name.name,item.value?.expression]));
 for(const name of ['actorId','sessionOwner','firstVisit','isCurrent','dialogOpen','inputActive','gestureActive','composing','onStart'])assert.ok(attributes.has(name),`actual invitation bridge supplies ${name}`);
 assert.equal(attributes.get('onStart')?.type,'Identifier');assert.equal(attributes.get('onStart')?.name,'openTutorial');
 assert.match(source.slice(attributes.get('firstVisit').start,attributes.get('firstVisit').end),/user\?\.newSession\s*===\s*true/);
});
