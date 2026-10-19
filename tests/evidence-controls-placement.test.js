import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../src/SceneEvidenceRenderers.jsx',import.meta.url),'utf8'),start=source.indexOf('const placeControls=useCallback(')+'const placeControls=useCallback('.length,end=source.indexOf(',[gl]);',start);assert.ok(start>30&&end>start);
const actual=Function('gl','getComputedStyle',`return (${source.slice(start,end)});`);
function fixture({width=310,height=35}={}){const bounds={left:0,top:100,width:390,height:800},footer={left:50,right:380,top:140,bottom:196,width:330,height:56},toolbar={left:0,right:390,top:100,bottom:132,width:390,height:32},root={querySelector:()=>({getBoundingClientRect:()=>toolbar}),querySelectorAll:()=>[{hidden:false,getBoundingClientRect:()=>footer}]},gl={domElement:{getBoundingClientRect:()=>bounds,closest:()=>root}},node={offsetWidth:width,offsetHeight:height,style:{}};return {place:actual(gl,()=>({display:'block',visibility:'visible'})),node,bounds,footer};}

test('actual compact closed evidence panel uses valid obstacle-free candidate below visible LOD footer',()=>{
 const {place,node,bounds,footer}=fixture();place(node);assert.equal(node.style.visibility,'');assert.equal(Number.parseFloat(node.style.top),footer.bottom-bounds.top+8);assert.equal(Number.parseFloat(node.style.left),72);assert.ok(bounds.top+Number.parseFloat(node.style.top)>=footer.bottom);assert.ok(Number.parseFloat(node.style.maxHeight)>=35);
});

test('actual placement rejects zero and nonfinite panel dimensions until a positive layout is measured',()=>{
 for(const value of [0,NaN,Infinity])for(const dimension of ['width','height']){const f=fixture({[dimension]:value});f.place(f.node);assert.equal(f.node.style.visibility,'hidden');assert.equal(f.node.style.left,undefined);f.node.offsetWidth=310;f.node.offsetHeight=35;f.place(f.node);assert.equal(f.node.style.visibility,'');assert.ok(Number.parseFloat(f.node.style.top)>=104);}
});

test('full readable details disclosure has a scoped native 44px hit target without font shrink',async()=>{
 const css=await readFile(new URL('../src/v4.css',import.meta.url),'utf8'),rule=css.match(/\.scene-evidence-details > summary \{([^}]+)\}/)?.[1];assert.ok(rule);assert.match(rule,/min-height:44px/);assert.match(rule,/box-sizing:border-box/);assert.match(rule,/display:list-item/);assert.doesNotMatch(rule,/font-size|pointer-events:none/);
});
