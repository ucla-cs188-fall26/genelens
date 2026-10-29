import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';

// Real exported registry/provider/components, with only native DOM output
// replaced by the established mounted host. Test children are registered through
// production effects; no fake store, registration function or status component.
const fixture=`
export function InformationFixture({mounted=true,generation=0,showA=true,showB=true,firstText='36 bp window',secondText='No displayed annotation; absence is not established.'}){
 return mounted?<SceneViewInformationProvider key={generation}>
  {showA&&<SceneViewInformation title="Sequence representation">{firstText}</SceneViewInformation>}
  {showB&&<SceneViewInformation title="Source status">{secondText}</SceneViewInformation>}
 </SceneViewInformationProvider>:null;
}`;
test('actual viewport information registers exact text and removes retired entries without world Html',async()=>{
 await mountedChrome('ScenePresentationContext',{},async f=>{
  const information=()=>f.env.nativeNodes().filter(node=>node.tag==='details'&&node.props.className==='scene-view-information'),sections=()=>f.env.nativeNodes().filter(node=>node.tag==='section');
  assert.equal(information().length,1);assert.equal(sections().length,2);const first=information()[0];assert.equal(first.props['aria-label'],'3D view information');assert.equal(first.props.open,undefined,'native information disclosure starts closed');assert.equal(first.props.style,undefined,'viewport information has no world-position transform');
  assert.ok(sections().some(node=>chromeText(node)==='Sequence representation36 bp window'));assert.ok(sections().some(node=>chromeText(node).includes('absence is not established.')));
  let stopped=0;first.props.onWheel({stopPropagation(){stopped++;}});first.props.onPointerDown({stopPropagation(){stopped++;}});assert.equal(stopped,2,'information owns its DOM scrolling/pointer interaction');
  await f.render({firstText:'500 bp window',showB:false});assert.equal(information().length,1);assert.equal(sections().length,1);assert.equal(chromeText(sections()[0]),'Sequence representation500 bp window');
  await f.render({showA:false});assert.equal(information().length,0,'last registration cleanup removes the disclosure');assert.equal(sections().length,0);
  await f.render({showA:true,firstText:'Restored exact caption'});assert.equal(information().length,1);assert.equal(sections().length,1);assert.equal(chromeText(sections()[0]),'Sequence representationRestored exact caption');
  const before=information()[0];await f.render({generation:1,firstText:'New viewport owner'});assert.notEqual(information()[0],before);assert.equal(information().length,1);assert.equal(sections().length,1);assert.equal(chromeText(sections()[0]),'Sequence representationNew viewport owner');
  await f.render({mounted:false});assert.equal(information().length,0);assert.equal(sections().length,0,'provider teardown leaves no DOM entry from an old viewport');
 },{componentExport:'InformationFixture',sourceTransform:(source,url)=>url.pathname.endsWith('/ScenePresentationContext.jsx')?source+fixture:source});
});
