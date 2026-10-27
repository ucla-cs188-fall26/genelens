import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {createMountedJsxTreeCapture} from './helpers/mounted-jsx-tree-capture.js';
import {semanticDetail} from '../src/scene-targets.js';
const require=createRequire(import.meta.url),url=new URL('../src/WorkspaceViewFooter.jsx',import.meta.url);
const source=(await readFile(url,'utf8')).replace(/^import (.+?) from (['"])([^'"]+)\2;/gm,(_,binding,q,p)=>`import ${binding} from ${JSON.stringify(p.startsWith('.')?new URL(p,url).href:pathToFileURL(require.resolve(p)).href)};`);
const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'globalThis.__lodFooter.create'});
const {default:Footer}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const nodes=tree=>{let result=[];function walk(value){if(!value||typeof value!=='object')return;if(value.type==='button')result.push(value);for(const child of [value.props?.children].flat(Infinity))walk(child);}walk(tree);return result;};
async function render(props={}){const capture=createMountedJsxTreeCapture();globalThis.__lodFooter=capture;try{return await capture.render(Footer,{chromosomeSpan:1000000,sceneLevel:'sequence',geneView:false,span:600,rotation:0,onDetail(){},onRotationChange(){},...props});}finally{delete globalThis.__lodFooter;}}
test('actual Helix preset reaches a helix from both coarse and close origins without changing renderer hysteresis',async()=>{
 let target;const tree=await render({onDetail:(label,span)=>{assert.equal(label,'Helix');target=span;}});nodes(tree).find(node=>node.props.children==='Helix').props.onClick();
 for(const origin of [72,100000]){const detail=semanticDetail(target,semanticDetail(origin));assert.equal(detail.skeleton,false,`Helix from ${origin}`);assert.equal(detail.labels,false);}
});
test('manual window changes do not claim a rendered mode or retain Gene active outside its scene',async()=>{
 const tree=await render();assert.deepEqual(nodes(tree).filter(node=>node.props.className==='active').map(node=>node.props.children),[]);
 const chrom=await render({sceneLevel:'chromosome',geneView:true});assert.deepEqual(nodes(chrom).filter(node=>node.props.className==='active').map(node=>node.props.children),['Chromosome']);
});

test('actual preset labels distinguish window choice from camera distance and preserve exact destinations',async()=>{
 let clicked;const tree=await render({span:450,onDetail:(...args)=>{clicked=args;}}),buttons=nodes(tree);
 assert.equal(tree.props.children[0].props['aria-label'],'Genomic window and context presets');
 assert.equal(tree.props.children[0].props.children[0].props.children,'Window presets');
 assert.deepEqual(buttons.filter(node=>node.props.className==='active').map(node=>node.props.children),['Helix']);
 for(const [label,span]of [['Bases',72],['Helix',450],['Sequence overview',100000],['Chromosome',1000000],['Genome',300000000]]){const button=buttons.find(node=>node.props.children===label);assert.match(button.props.title,/camera distance is separate/);button.props.onClick();assert.deepEqual(clicked,[label,span]);}
});
