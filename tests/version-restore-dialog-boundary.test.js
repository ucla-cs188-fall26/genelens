import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url);
let source=await readFile(new URL('../src/VersionRestoreDialog.jsx',import.meta.url),'utf8');
source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`).replace("import Modal from './WorkspaceModal.jsx';",'const Modal="test-canonical-modal";');
const {code}=await transform(source,{loader:'jsx',format:'esm'}),Restore=(await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(text).join('');}
const preview={workspaceName:'Captured A',parentRevision:7,revision:3,source:{genome:'hg38',chrom:'chrA',length:1500,annotations:2,sketches:1,sequenceUnchanged:false},target:{genome:'hg19',chrom:'chrB',sequence:'ACGT'.repeat(400),annotations:[],freeformAnnotations:[]},submitting:false};

test('production restore dialog preserves captured owner/source summary and bounded readonly preview',()=>{
 const close=()=>{},confirm=()=>{},tree=Restore({preview,current:true,readOnly:false,onClose:close,onConfirm:confirm}),all=nodes(tree);
 assert.equal(tree.type,'test-canonical-modal');assert.equal(tree.props.title,'Preview version restoration');assert.equal(tree.props.onClose,close);assert.equal(tree.key,null);assert.ok(text(tree).includes('Workspace: Captured A · previewed at revision 7.'));assert.ok(text(tree).includes('chrA'));assert.ok(text(tree).includes('chrB'));assert.ok(text(tree).includes('2 at preview → 0'));assert.ok(text(tree).includes('Working DNA will change.'));
 const dna=all.find(n=>n.type==='textarea');assert.equal(dna.props.readOnly,true);assert.equal(dna.props.rows,4);assert.equal(dna.props.value,preview.target.sequence.slice(0,1000));assert.equal(dna.props.value.length,1000);
 assert.equal(all.find(n=>n.type==='button'&&text(n)==='Cancel restoration').props.onClick,close);assert.equal(all.find(n=>n.type==='button'&&text(n)==='Confirm restoration').props.onClick,confirm);
});

test('production restore confirmation retains readonly/current/submitting gates and stale warning',()=>{
 for(const readOnly of [false,true])for(const current of [false,true])for(const submitting of [false,true]){
  const all=nodes(Restore({preview:{...preview,submitting},current,readOnly}));assert.equal(all.find(n=>n.type==='button'&&text(n)==='Confirm restoration').props.disabled,readOnly||!current||submitting);assert.equal(all.some(n=>n.props?.role==='status'),!current);
 }
 assert.ok(text(Restore({preview:{...preview,source:{...preview.source,sequenceUnchanged:true}},current:true,readOnly:false})).includes('Sequence unchanged.'));
});
