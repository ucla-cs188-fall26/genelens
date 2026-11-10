import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {semanticDetail} from '../src/scene-targets.js';
const nodes=tree=>tree.buttons;
async function render(props={}){return mountedChrome('WorkspaceViewFooter',{chromosomeSpan:1000000,sceneLevel:'sequence',geneView:false,span:600,rotation:0,onDetail(){},onRotationChange(){},...props},({all})=>({buttons:all.filter(node=>node.type==='button'),groups:all.filter(node=>node.props.role==='group')}));}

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
 const group=tree.groups.find(node=>node.props['aria-label']==='View level');assert.ok(group);
 assert.match(chromeText(group),/View level/);assert.match(chromeText(group),/Molecule/);assert.match(chromeText(group),/Genomic context/);
 assert.deepEqual(buttons.filter(node=>node.props.className==='active').map(node=>node.props.children),['Helix']);
 for(const [label,span]of [['Bases',72],['Helix',450],['Sequence overview',100000],['Chromosome',1000000],['Genome',300000000]]){const button=buttons.find(node=>node.props.children===label);assert.match(button.props.title,/camera distance is separate/);button.props.onClick();assert.deepEqual(clicked,[label,span]);}
});
