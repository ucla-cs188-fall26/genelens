import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createMountedJsxTreeCapture} from './helpers/mounted-jsx-tree-capture.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {act} from 'react';
const require=createRequire(import.meta.url);
async function production(name,mounted=false){
 let source=await readFile(new URL(`../src/${name}.jsx`,import.meta.url),'utf8');
 source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`)
 .replace(/import \{([^}]+)\} from 'lucide-react';/g,(_,names)=>'const '+names.split(',').map(name=>`${name.trim()}=${JSON.stringify('test-'+name.trim())}`).join(',')+';')
 .replace("import Modal from './WorkspaceModal.jsx';",'const Modal="test-canonical-modal";');
 if(mounted)source+='\nconst native=(...args)=>globalThis.__renameBoundaryCapture.create(...args);';
 const {code}=await transform(source,{loader:'jsx',format:'esm',...(mounted?{jsxFactory:'native'}:{})});
 return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}
const {NewWorkspaceDialog:NewDialog,RenameWorkspaceDialog:RenameDialog}=await production('WorkspaceCreationDialogs'),{default:Account}=await production('AccountDialog');
const {RenameWorkspaceDialog:MountedRename}=await production('WorkspaceCreationDialogs',true),capture=createMountedJsxTreeCapture();
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(text).join('');}

test('production creation dialog preserves controlled drafts, canonical modal and immutable preview disclosure',()=>{
 const close=()=>{},name=()=>{},sequence=()=>{},create=()=>{},preview={records:[{id:'first',sequence:'ACGN'},{id:'second',sequence:'TT'}]},props={name:'Draft name',sequence:'>first\nACGN',preview,onNameChange:name,onSequenceChange:sequence,onCreate:create,onClose:close},tree=NewDialog(props),all=nodes(tree);
 assert.equal(tree.type,'test-canonical-modal');assert.equal(tree.props.title,'Create a DNA sequence');assert.equal(tree.props.onClose,close);assert.equal(tree.key,null);
 assert.equal(all.find(n=>n.type==='input').props.value,'Draft name');assert.equal(all.find(n=>n.type==='input').props.onChange,name);
 const dna=all.find(n=>n.type==='textarea');assert.equal(dna.props['aria-label'],'New DNA sequence');assert.equal(dna.props.value,props.sequence);assert.equal(dna.props.onChange,sequence);assert.equal(dna.props.placeholder,'ACGTACGT…');
 const status=all.find(n=>n.props?.role==='status');assert.ok(text(status).includes('2 separate record(s): first · 4 bases; second · 2 bases'));assert.ok(text(status).includes('IUPAC symbols preserved; assembly and circularity unresolved.'));
 const button=all.find(n=>n.type==='button');assert.equal(button.props.disabled,false);assert.equal(button.props.onClick,create);
 const invalid=nodes(NewDialog({...props,preview:{records:[],error:'Invalid DNA'}}));assert.equal(text(invalid.find(n=>n.props?.role==='status')),'Invalid DNA');assert.equal(invalid.find(n=>n.type==='button').props.disabled,true);
});

test('production rename dialog delegates the guarded App save callback without local async/session state',async()=>{
 const close=()=>{},change=()=>{},save=()=>{};let tree;const prior=globalThis.__renameBoundaryCapture;globalThis.__renameBoundaryCapture=capture;try{tree=await capture.render(MountedRename,{name:'Working name',onNameChange:change,onSave:save,onClose:close});}finally{if(prior===undefined)delete globalThis.__renameBoundaryCapture;else globalThis.__renameBoundaryCapture=prior;}const all=nodes(tree);
 assert.equal(tree.type,'test-canonical-modal');assert.equal(tree.props.title,'Rename workspace');assert.equal(tree.props.onClose,close);assert.equal(all.find(n=>n.type==='input').props.value,'Working name');assert.equal(all.find(n=>n.type==='input').props.onChange,change);assert.equal(all.find(n=>n.type==='button').props.onClick,save);assert.equal(text(all.find(n=>n.type==='button')),'Save name');
});

test('pending creation presentation disables only submission while retaining editable captured input and close',()=>{
 const name=()=>{},sequence=()=>{},close=()=>{},tree=NewDialog({name:'Newer input',sequence:'ACGT',preview:{records:[{id:'one',sequence:'ACGT'}]},pending:true,pendingLabel:'Creating sequences',onNameChange:name,onSequenceChange:sequence,onCreate:()=>{},onClose:close}),all=nodes(tree);
 assert.equal(tree.props.onClose,close);assert.equal(all.find(n=>n.type==='button').props.disabled,true);assert.equal(all.find(n=>n.type==='input').props.onChange,name);assert.equal(all.find(n=>n.type==='input').props.disabled,undefined);assert.equal(all.find(n=>n.type==='textarea').props.onChange,sequence);assert.ok(all.some(n=>n.props?.role==='status'&&text(n).includes('Closing does not cancel')));
});

test('production account dialog preserves controlled register/login forms, mode choices and native validation',async()=>{
 const calls=[],close=()=>{},signout=()=>{},submit=()=>{},name=()=>{},email=()=>{},password=()=>{},base={userName:'Researcher',name:'Draft person',email:'draft@example.test',password:'retained password',onClose:close,onSignOut:signout,onSubmit:submit,onNameChange:name,onEmailChange:email,onPasswordChange:password,onModeChange:mode=>calls.push(mode)};
 for(const guest of [true,false])for(const mode of ['register','login']){
  await mountedChrome('AccountDialog',{...base,guest,mode},async f=>{
  if(!guest)await act(async()=>f.env.nativeNodes().find(node=>node.tag==='button'&&node.props.children==='Switch account').props.onClick());
  const tree=f.env.output,all=f.env.nativeNodes().map(node=>({type:node.tag,props:node.props})),form=all.find(n=>n.type==='form');assert.equal(tree.type.name,'Modal');assert.equal(tree.props.title,guest?'Save your research':'Your account');assert.equal(tree.props.onClose,close);assert.equal(form.props.onSubmit,submit);assert.equal(form.props.hidden,false);
  const fields=all.filter(n=>n.type==='input');assert.deepEqual(fields.map(n=>n.props['aria-label']),mode==='register'?['Your name','Email','Password']:['Email','Password']);
  for(const field of fields){assert.equal(field.props.required,true);if(field.props['aria-label']==='Your name'){assert.equal(field.props.value,base.name);assert.equal(field.props.onChange,name);}if(field.props['aria-label']==='Email'){assert.equal(field.props.type,'email');assert.equal(field.props.value,base.email);assert.equal(field.props.onChange,email);}if(field.props['aria-label']==='Password'){assert.equal(field.props.type,'password');assert.equal(field.props.minLength,10);assert.equal(field.props.value,base.password);assert.equal(field.props.onChange,password);}}
  const tabs=all.find(n=>n.props?.className==='auth-tabs');assert.deepEqual(tabs.props.children.map(n=>n.props.className),mode==='register'?['active','']:['','active']);tabs.props.children.forEach(n=>n.props.onClick());
  const signoutButton=all.find(n=>n.type==='button'&&text(n)==='Sign out');assert.equal(!!signoutButton,!guest);if(signoutButton)assert.equal(signoutButton.props.onClick,signout);
  assert.equal(all.find(n=>n.props?.type==='submit').props.className,'primary');
  });
 }
 assert.deepEqual(calls,['register','login','register','login','register','login','register','login']);
});

test('App keeps conditional modal mounts, shared draft owners, session guard and auth field/session callbacks',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.match(app,/modal === "new" && <NewWorkspaceDialog name=\{newName\} sequence=\{newSequence\} preview=\{newSequencePreview\}/);assert.match(app,/onCreate=\{newDocument\}/);
 assert.match(app,/modal === "rename" && <RenameWorkspaceDialog name=\{renameDraft.name\}/);assert.match(app,/rename:name=>action\('rename',\{name\}\)/);assert.match(app,/refreshList,captureModalSession,isCurrentModalSession/);assert.match(app,/onNameChange=\{renameDraft.changeName\} onClose=\{renameDraft.close\} onSave=\{renameDraft.save\}/);
 assert.match(app,/modal === "auth" && <AccountDialog guest=\{user\?\.guest\?\?true\} userName=\{user\?\.name\|\|''\} mode=\{authMode\} name=\{auth\.name\} email=\{auth\.email\} password=\{auth\.password\}/);assert.match(app,/onModeChange=\{changeAuthMode\} onSubmit=\{signIn\}/);
 assert.match(app,/onSignOut=\{signOut\}/);assert.match(app,/onNameChange=\{\(e,expected\)=>changeAuthField\('name',e\.target\.value,expected\)\} onEmailChange=\{\(e,expected\)=>changeAuthField\('email',e\.target\.value,expected\)\} onPasswordChange=\{\(e,expected\)=>changeAuthField\('password',e\.target\.value,expected\)\}/);
 assert.equal((app.match(/\{accountDialog\}/g)||[]).length,2,'Same controlled account dialog remains reachable in session gate and workspace');
});
