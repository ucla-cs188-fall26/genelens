import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
const props={value:'BRCA1',matches:[],suggestionIndex:-1,searching:false,decode:value=>value};

for(const [location,expected]of [
 [{assembly:'hg38',chrom:'chr17',center:150,span:100,strand:'-',domain:'reference',bounds:{start:0,end:1000}},'Reference context · hg38 / chr17:101–200 · − strand'],
 [{assembly:'custom',chrom:'SIMULATED construct',center:50,span:100,strand:'+',domain:'project',bounds:{start:0,end:100}},'Working DNA · custom / SIMULATED construct:1–100 · + strand'],
 [{assembly:'hg38',chrom:'chr17',center:150,span:100,strand:'+',domain:'reference',level:'genome'},'Reference context · hg38 genome atlas · no single interval'],
 [{assembly:'custom',chrom:'SIMULATED',center:1000,span:100,strand:'-',domain:'project',replaying:true,bounds:{start:990,end:1010}},'Replay · Working DNA · custom / SIMULATED:991–1,010 · − strand'],
 [{assembly:'hg38',chrom:'chr17',center:150,span:100,strand:'-',domain:'reference'},'Reference context · hg38 / chr17:101–200 · − strand · extent unknown'],
])test('actual combined location describes '+location.domain+' coordinates and strand without a second input or navigation',()=>mountedChrome('GenomeSearch',{...props,location},({all})=>{
 const summary=all.find(node=>node.props['data-current-location']===true);assert.ok(summary,'current visible location must be discoverable within search');assert.equal(chromeText(summary),expected);assert.equal(summary.props.role,undefined);assert.equal(summary.props['aria-live'],undefined,'camera motion does not produce a persistent live-region announcement');
 const input=all.filter(node=>node.type==='input');assert.equal(input.length,1);assert.equal(input[0].props['aria-label'],'Search genome');assert.equal(input[0].props['aria-describedby'],summary.props.id);assert.equal(typeof summary.props.id,'string');assert.ok(summary.props.id.length>0);assert.equal(input[0].props.value,'BRCA1');
 assert.equal(all.filter(node=>node.type==='form').length,1);assert.equal(all.filter(node=>node.type==='button').length,1);
}));

test('combined location preserves literal actual search/IME/navigation handlers and selected-suggestion identity',()=>{
 const calls=[],names=['onSubmit','onKeyDown','onCompositionStart','onCompositionEnd','onBlur','onChange'],handlers=Object.fromEntries(names.map(name=>[name,event=>calls.push([name,event])])),match={name:'SIMULATED gene',description:'fixture',chrom:'chr1',start:1,end:3,source:'SIMULATED'},navigate=record=>calls.push(['navigate',record]);
 return mountedChrome('GenomeSearch',{...props,...handlers,matches:[match],suggestionIndex:0,onNavigate:navigate,location:{assembly:'hg38',chrom:'chr1',center:2,span:2,strand:'+',domain:'reference'}},({all})=>{
  const input=all.find(node=>node.type==='input'),form=all.find(node=>node.type==='form');assert.equal(form.props.onSubmit,handlers.onSubmit);for(const name of names.slice(1))assert.equal(input.props[name],handlers[name]);assert.equal(input.props['aria-activedescendant'],'genome-suggestion-0');assert.equal(input.props['aria-expanded'],true);assert.deepEqual(calls,[],'description does not navigate or mutate input');const option=all.find(node=>node.props.role==='option');option.props.onClick();assert.deepEqual(calls,[['navigate',match]]);
 });
});

test('actual App binds combined location to displayed view/domain/strand without another search-state owner',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser'),all=[];
 function visit(node){if(!node||typeof node!=='object')return;if(node.type)all.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}visit(parse(source,{sourceType:'module',plugins:['jsx']}));
 const search=all.filter(node=>node.type==='JSXOpeningElement'&&node.name.name==='GenomeSearch');assert.equal(search.length,1);const location=search[0].attributes.find(item=>item.name?.name==='location')?.value.expression;assert.ok(location,'same actual GenomeSearch receives current location');assert.equal(location.type,'CallExpression');assert.equal(location.callee.name,'workspaceLocationContext');const fields=Object.fromEntries(location.arguments[0].properties.map(item=>[item.key.name,source.slice(item.value.start,item.value.end)]));assert.deepEqual(fields,{state:'state',view:'shownView',strand:'activeStrand',level:'sceneLevel',replaying:'historyIndex!==null',chromosomeAssembly:'chromosomeAssembly',chromosomes:'chromosomes'});
 for(const [name,value]of [['value','search'],['matches','matches'],['onSubmit','searchGenome'],['onNavigate','navigate']])assert.equal(search[0].attributes.find(item=>item.name?.name===name).value.expression.name,value);
});

test('description identity is stable through camera/query updates and unique between actual mounted instances',async()=>{
 const ids=[],calls=[],location={assembly:'hg38',chrom:'chr1',center:50,span:100,strand:'+',domain:'reference',bounds:{start:0,end:1000}};
 for(let index=0;index<2;index++)await mountedChrome('GenomeSearch',{...props,location,onChange:()=>calls.push('change'),onNavigate:()=>calls.push('navigate')},async({all,render})=>{
  const summary=all.find(node=>node.props['data-current-location']===true);ids.push(summary.props.id);const updated=await render({location:{...location,center:200,strand:'-'},value:'typed query'}),next=updated.find(node=>node.props['data-current-location']===true),input=updated.find(node=>node.type==='input');assert.equal(next.props.id,summary.props.id);assert.equal(input.props['aria-describedby'],summary.props.id);assert.equal(input.props.value,'typed query');assert.match(chromeText(next),/chr1:151–250 · − strand/);assert.equal(next.props['aria-live'],undefined);assert.deepEqual(calls,[]);
 });
 assert.notEqual(ids[0],ids[1]);
});
