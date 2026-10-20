import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),css=await readFile(new URL('../src/v4.css',import.meta.url),'utf8');
test('shared common ancestor reservation mirrors valid dock cap and conservative invalid auto height',()=>{
 const match=app.match(/'--sequence-dock-height':`\$\{([^}]+)\}%`/);assert.ok(match);const compute=Function('shownView','return '+match[1]);
 for(const [value,expected] of [[undefined,28],[0,28],[NaN,28],[20,20],[28,28],[50,50],[100,50],[-1,50],[Infinity,50]])assert.equal(compute({dockHeight:value}),expected,String(value));
 assert.match(app,/<div className="browser-layout" style=\{\{'--sequence-dock-height'/);
});
test('visible dock reserves geometry not stacking and short narrow inspector composition shares same rendered cap',()=>{
 assert.match(css,/browser-card:has\(> \.studio-bottom-dock:not\(\[hidden\]\)\) > \.exact-tools[^}]*bottom:calc\(var\(--sequence-dock-reserved-height\)/);
 assert.match(css,/--sequence-dock-bottom:37px/);assert.match(css,/--sequence-dock-bottom:102px/);
 assert.match(css,/@media\(max-width:1100px\) and \(max-height:760px\)/);
 assert.match(css,/--sequence-dock-reserved-height:min\(var\(--sequence-dock-height,28%\),max\(64px/);
 assert.match(css,/max-height:var\(--sequence-dock-reserved-height\)!important/);
 assert.match(css,/top:calc\(var\(--above-dock-midpoint\) \+ 8px\); bottom:calc\(var\(--sequence-dock-reserved-height\)/);
 const start=css.indexOf('/* Exact tools and the conventional dock'),end=css.indexOf('\n.studio-app > .highlight-status-host',start);assert.ok(start>=0&&end>start);const dockGeometryRules=css.slice(start,end).replace(/\/\*[\s\S]*?\*\//g,'');assert.equal(dockGeometryRules.includes('z-index:'),false);
});
test('shared midpoint subtracts dock gap before splitting, leaving both minimum scrollports',()=>{
 const declaration=css.match(/--above-dock-midpoint:calc\(\(([^;]+)\) \/ 2\);/);assert.ok(declaration);
 const expression=declaration[1].replace('100%','height').replace('var(--sequence-dock-reserved-height)','dock').replace('var(--sequence-dock-bottom,37px)','bottom').replace('var(--exact-tools-top,100px)','top').replaceAll('px','');
 const midpoint=Function('height','dock','bottom','top','return ('+expression+') / 2');
 for(const [height,top,bottom] of [[640,110,102],[500,100,37],[540,110,102]]){
  const dock=height-top-bottom-160,mid=midpoint(height,dock,bottom,top),tools=(mid-8)-top,inspector=(height-dock-bottom-12)-(mid+8);
  assert.equal(tools,66);assert.equal(inspector,66);assert.ok(tools>=64&&inspector>=64);
 }
});
