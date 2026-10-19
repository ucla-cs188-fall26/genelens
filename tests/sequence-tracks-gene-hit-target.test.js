import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url),url=new URL('../src/SequenceTracks.jsx',import.meta.url);
let source=await readFile(url,'utf8');
// Execute the complete production hook/projection body. Capture the actual JSX
// instead of mounting browser SVG nodes into Fiber; native hit testing remains
// the unchanged transition-intents browser assertion.
source=source.replace('  return (','  captured = (');
const end=source.lastIndexOf('\n}');assert.ok(end>0);source=source.slice(0,end)+'\n  return null;'+source.slice(end)+'\nexport let captured;';
source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
const {code}=await transform(source,{loader:'jsx',format:'esm'}),module=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}

for(const withExon of [false,true])test(`mounted gene row has bounded pointer target and retains ${withExon?'exon-specific':'whole-gene'} selection`,async()=>{
 const oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:20,height:20},root=createRoot(canvas),selected=[],feature={id:'source-gene',name:'SIMULATED gene B '+ 'long saved name '.repeat(30),genome:'hg38',chrom:'chr2',start:900002,end:900010,...(withExon?{details:{exonStarts:'900003',exonEnds:'900006'}}:{})};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  for(const view of [{center:900018,span:36},{center:900018,span:100},{center:900018,span:300},{center:899991,span:36}]){
  const {span}=view;await act(async()=>root.render(React.createElement(module.default,{state:{genome:'custom',chrom:'chrA',start:900000,sequence:'A'.repeat(120),annotations:[],overlays:{}},view,data:{tracks:[{id:'source-track',kind:'genes',features:[feature]}]},peers:[],onSelect:record=>selected.push(record),onHover(){},onRange(){}})));
  const group=nodes(module.captured).find(node=>node.props?.className==='track-feature');assert.ok(group);const all=nodes(module.captured),hit=all.find(node=>node.props?.['data-gene-hit-target']==='true');assert.ok(hit);assert.equal(hit.props.onClick,group.props.onClick);assert.equal(hit.props.onPointerOver,group.props.onPointerOver);assert.equal(hit.props.onPointerOut,group.props.onPointerOut);assert.equal(hit.props.role,undefined);assert.equal(hit.props.tabIndex,undefined);assert.equal(hit.props.pointerEvents,'all');assert.equal(hit.props.fill,'transparent');assert.equal(hit.props.y,64);assert.equal(hit.props.height,24);assert.ok(hit.props.x>=144);assert.ok(hit.props.x+hit.props.width<=980);assert.ok(hit.props.y+hit.props.height<62+27);
  // The former dead central point (gene line at y71, label baseline y86)
  // is inside a painted pointer target, without making label text interactive.
  const middle={x:hit.props.x+hit.props.width/2,y:79};assert.ok(middle.y>=hit.props.y&&middle.y<=hit.props.y+hit.props.height);assert.ok(middle.x>=hit.props.x&&middle.x<=hit.props.x+hit.props.width);
  const label=all.find(node=>node.props?.['data-gene-label-viewport']==='true');if(span<300){assert.ok(label);assert.equal(label.type,'foreignObject');assert.equal(label.props.pointerEvents,'none');assert.equal(label.props.x,hit.props.x+3);assert.equal(label.props.x+label.props.width,hit.props.x+hit.props.width);assert.ok(label.props.y>=hit.props.y);assert.ok(label.props.y+label.props.height<=hit.props.y+hit.props.height);assert.equal(hit.props.width,Math.min(240,980-hit.props.x));const html=nodes(label).find(node=>node.type==='div');assert.equal(html.props.style.pointerEvents,'none');assert.equal(html.props.style.overflow,'hidden');assert.equal(html.props.style.textOverflow,'ellipsis');assert.equal(html.props.style.whiteSpace,'nowrap');assert.ok(html.props.children.startsWith(feature.name));}else assert.equal(label,undefined);
  assert.ok(group.props['aria-label'].startsWith(feature.name+':'));assert.ok(nodes(group).find(node=>node.type==='title').props.children.includes(feature.name));group.props.onClick();assert.equal(selected.at(-1).id,feature.id);assert.equal(selected.at(-1).chrom,'chr2');assert.equal(selected.at(-1).track,'source-track');
  const exon=all.find(node=>node.props?.['data-exon']==='true');if(withExon){assert.ok(exon);assert.ok(all.indexOf(hit)<all.indexOf(exon),'hit target must remain behind specific exon targets');let stopped=false;exon.props.onClick({stopPropagation(){stopped=true;}});assert.equal(stopped,true);assert.equal(selected.at(-1).kind,'Exon');assert.deepEqual([selected.at(-1).start,selected.at(-1).end],[900003,900006]);}else assert.equal(exon,undefined);
  }
 }finally{await act(async()=>root.unmount());if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
});

test('all row hit backgrounds precede every gene foreground so a later label region cannot cover an earlier exon',async()=>{
 const oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20},root=createRoot(canvas),selected=[];
 const features=[{id:'earlier',name:'Earlier exon gene',start:900010,end:900020,details:{exonStarts:'900012',exonEnds:'900018'}},{id:'later',name:'Later long label '.repeat(30),start:900002,end:900010}];
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(module.default,{state:{genome:'custom',chrom:'chrA',start:900000,sequence:'A'.repeat(120),annotations:[],overlays:{}},view:{center:900050,span:100},data:{tracks:[{id:'source-track',kind:'genes',features}]},peers:[],onSelect:record=>selected.push(record),onHover(){},onRange(){}})));
  const all=nodes(module.captured),backgrounds=all.filter(node=>node.props?.['data-gene-hit-target']==='true'),groups=all.filter(node=>node.props?.className==='track-feature');assert.equal(backgrounds.length,2);assert.equal(groups.length,2);assert.equal(all.filter(node=>node.props?.role==='button').length,2);
  for(const background of backgrounds){assert.ok(groups.every(group=>all.indexOf(background)<all.indexOf(group)));assert.equal(background.props.role,undefined);assert.equal(background.props.tabIndex,undefined);}
  const earlier=groups.find(node=>node.props['aria-label'].startsWith('Earlier')),later=groups.find(node=>node.props['aria-label'].startsWith('Later')),exon=nodes(earlier).find(node=>node.props?.['data-exon']==='true'),laterHit=backgrounds.find(node=>node.props['data-feature-id']==='later');assert.ok(exon);
  const point={x:Number(exon.props.x)+Number(exon.props.width)/2,y:Number(exon.props.y)+Number(exon.props.height)/2};const covers=node=>point.x>=Number(node.props.x)&&point.x<=Number(node.props.x)+Number(node.props.width)&&point.y>=Number(node.props.y)&&point.y<=Number(node.props.y)+Number(node.props.height);
  assert.ok(covers(laterHit),'fixture must exercise actual cross-gene overlap');const paintedTargets=all.filter(node=>node.type==='rect'&&node.props.onClick&&covers(node));assert.equal(paintedTargets.at(-1),exon,'specific earlier exon is above every expanded background');let stopped=false;paintedTargets.at(-1).props.onClick({stopPropagation(){stopped=true;}});assert.equal(stopped,true);assert.equal(selected.length,1);assert.equal(selected[0].kind,'Exon');assert.equal(selected[0].id,'earlier');assert.deepEqual([selected[0].start,selected[0].end],[900012,900018]);
  assert.equal(laterHit.props.onClick,later.props.onClick);laterHit.props.onClick();assert.equal(selected.at(-1).id,'later');let prevented=false;earlier.props.onKeyDown({key:'Enter',preventDefault(){prevented=true;}});assert.equal(prevented,true);assert.equal(selected.at(-1).id,'earlier');assert.equal(selected.at(-1).kind,'genes');
 }finally{await act(async()=>root.unmount());if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
});
