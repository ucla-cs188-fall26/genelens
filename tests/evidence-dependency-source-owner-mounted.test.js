import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {initialState,applyAction} from '../shared/model.js';
import {useEvidenceDependencySourceOwner} from '../src/use-evidence-dependency-source-owner.js';
import {evidenceDependencyCanonicalKey} from '../shared/evidence-dependency-source-receipt.js';
const source=id=>({id,source:'UCSC',assembly:'hg38',catalogId:'catalog-'+id,sourceTrack:'provider-'+id,kind:'conservation',type:'bigWig',sourceVersion:'v1',features:[]});
async function fixture(run){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const a=source('a'),b=source('b'),state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:20,sequence:'N'.repeat(20),source:'UCSC',tracks:[a,b]}}),workRef={current:{id:'workspace',state,initial:state,revision:0,events:[]}};let live=true,current,root,props={owner:{},work:workRef.current,workRef,assembly:'hg38',catalog:[],historyIndex:null,isCurrent:()=>live};
 function Probe(){current=useEvidenceDependencySourceOwner(props);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Probe)));};
 const append=(type,payload)=>{const work=workRef.current,event={id:'event-'+(work.revision+1),type,payload};workRef.current={...work,state:applyAction(work.state,event),events:[...work.events,event],revision:work.revision+1};};
 try{const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({a,b,append,render,workRef,get current(){return current;},key:intent=>evidenceDependencyCanonicalKey(intent,'hg38','workspace'),revoke:()=>{live=false;}});}finally{if(root)await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}

test('actual per-source hook preserves A across B receipts and neutral commits while A source ABA retires before React',()=>fixture(async f=>{
 const parent=f.current,a=parent.forSource(f.a,f.key(f.a)),b=parent.forSource(f.b,f.key(f.b));assert.ok(a);assert.ok(b);assert.equal(a.isCurrent(),true);f.append('overlay',{key:'b',enabled:false});assert.equal(a.isCurrent(),true);assert.equal(b.isCurrent(),false);assert.equal(parent.isCurrent(),true);await f.render({work:f.workRef.current});assert.equal(a.isCurrent(),true);f.append('view',{center:99});await f.render({work:f.workRef.current});const neutral=f.current;f.append('view',{rotation:1});await f.render({work:f.workRef.current});assert.equal(f.current,neutral);assert.equal(a.isCurrent(),true);
 f.append('overlay',{key:'a',enabled:false});f.append('overlay',{key:'a',enabled:true});assert.equal(a.isCurrent(),false);await f.render({work:f.workRef.current});assert.equal(a.isCurrent(),false);const next=f.current.forSource(f.a,f.key(f.a));assert.ok(next);assert.notEqual(next,a);assert.equal(next.isCurrent(),true);
}));

test('hard DNA receipt and owner/history replacement retire source children without borrowing a new incarnation',()=>fixture(async f=>{
 const a=f.current.forSource(f.a,f.key(f.a));f.append('edit',{start:0,end:1,sequence:'A'});f.append('edit',{start:0,end:1,sequence:'N'});assert.equal(a.isCurrent(),false);assert.equal(f.current.isCurrent(),false);await f.render({work:f.workRef.current});assert.equal(a.isCurrent(),false);const fresh=f.current.forSource(f.a,f.key(f.a));assert.equal(fresh.isCurrent(),true);await f.render({owner:{}});assert.equal(fresh.isCurrent(),false);await f.render({historyIndex:0});assert.equal(f.current.forSource(f.a,f.key(f.a)),null);
}));

test('per-source hook refuses forged key malformed canonical prefix and reentrant scientific receipt replacement',()=>fixture(async f=>{
 assert.equal(f.current.forSource(f.a,'public-id-a'),null);const a=f.current.forSource(f.a,f.key(f.a));f.append('view',{center:33});const actual=f.workRef.current;f.workRef.current={...actual,events:[]};assert.equal(a.isCurrent(),false);f.workRef.current=actual;await f.render({work:actual,isCurrent:()=>{f.append('edit',{start:0,end:1,sequence:'A'});return true;}});assert.equal(f.current.isCurrent(),false);assert.equal(f.current.forSource(f.a,f.key(f.a)),null);
}));
