import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {initialState,applyAction} from '../../shared/model.js';
import {markAnnotationInspection,resolveAnnotationInspection} from '../../shared/annotation-inspection.js';
import {workspaceLocationContext,workspaceLocationLabel} from '../../shared/workspace-location-context.js';
const source=await readFile(new URL('../../e2e/v5-annotation-roster.spec.js',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser'),tree=parse(source,{sourceType:'module'}).program;
const body=tree.body.find(node=>node.type==='ForOfStatement').body.expression.arguments[1].body.body,collected=[];
for(const node of body){const text=source.slice(node.start,node.end);if(text.includes('await page.addInitScript'))break;if(text.includes('await page.setViewportSize'))continue;collected.push(text);}
const results=[];
for(const layout of ['studio','immersive']){
 const value=Function('initialState','applyAction','layout',collected.join('\n')+';return {work,canonical,draft,raw,first,tail};')(initialState,applyAction,layout),state=value.work.state,tail=state.annotations[50];
 assert.equal(state.start,0);assert.equal(state.source,'SIMULATED');assert.equal(state.genome,'custom');assert.equal(state.chrom,'SIMULATED-roster');assert.equal(state.sequence.length,240);assert.equal(state.reference,state.sequence);assert.equal(value.work.revision,53);assert.equal(value.work.events.length,53);assert.equal(state.annotations.length,51);assert.equal(new Set(state.annotations.map(row=>row.id)).size,51);assert.equal(tail.label,'SIMULATED tail 51');
 const inspection=resolveAnnotationInspection(markAnnotationInspection(tail,value.work.id),{workspaceId:value.work.id,documentState:state});assert.equal(inspection.status,'active');assert.equal(inspection.domain,'project');assert.deepEqual([inspection.localTarget.absoluteStart,inspection.localTarget.absoluteEnd],[100,102]);
 const location=workspaceLocationContext({state,view:{center:101,span:36},strand:'+',level:'sequence',replaying:false});assert.deepEqual(location.bounds,{start:0,end:240});assert.match(workspaceLocationLabel(location),/84–119/);assert.equal(value.draft.baselineLabel,'SIMULATED prior baseline');
 results.push({layout,start:state.start,referenceEqualsDNA:true,source:state.source,extent:location.bounds,revision:53,rows:51,tailId:tail.id,tailStatus:inspection.status,tailAbsoluteInterval:[100,102],frameLabel:workspaceLocationLabel(location)});
}
console.log(JSON.stringify({fixtureSHA256:createHash('sha256').update(source).digest('hex'),results},null,2));
