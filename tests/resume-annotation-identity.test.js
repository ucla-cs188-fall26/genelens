import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {recoverResumeTarget} from '../shared/session-resume.js';
import {markAnnotationInspection,resolveAnnotationInspection} from '../shared/annotation-inspection.js';

function fixture({boundary=false,reference=false}={}){
 const initial=initialState(),events=[];let state=initial;
 const append=event=>{events.push(event);state=applyAction(state,event);};
 append({id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:100,sequence:'A'.repeat(40),source:'SIMULATED'}});
 append({id:'note',type:'annotation',payload:reference?{kind:'highlight',anchor:{domain:'reference',kind:'interval',assembly:'hg38',contig:'chr2',start:1000,end:1010}}:{kind:boundary?'pin':'highlight',start:4,end:boundary?4:10,label:'Original'}});
 const annotation=state.annotations[0],selected=markAnnotationInspection({...annotation,start:reference?1000:104,end:reference?1010:boundary?104:110},'w');
 const saved={revision:events.length,sequenceRevision:state.sequenceRevision.id,genome:'hg38',chrom:'chr1',start:100,range:{start:20,end:24},selected,view:{center:131,span:100,camera:{position:[0,2,21],target:[0,0,0]}}};
 return {saved,append,work:()=>({id:'w',initial,state,events:[...events],revision:events.length})};
}

test('resume resolves moved interval and boundary identities while preserving independent camera and range',()=>{
 for(const boundary of [false,true]){
  const f=fixture({boundary}),prior=structuredClone(f.saved);f.append({id:'move',type:'updateAnnotation',payload:{id:'note',label:'Moved',anchor:boundary?{kind:'boundary',boundary:16}:{kind:'interval',start:16,end:22}}});
  const work=f.work(),before=structuredClone(work),result=recoverResumeTarget(f.saved,work);assert.equal(result.status,'resolved');assert.deepEqual(result.range,prior.range);assert.deepEqual(result.view,prior.view);assert.deepEqual(result.selected.inspectionTarget,prior.selected.inspectionTarget);assert.equal(result.selected.name,'Moved');assert.deepEqual([result.selected.start,result.selected.end],[116,boundary?116:122]);assert.deepEqual(result.selected.anchor,work.state.annotations[0].anchor);assert.deepEqual(work,before);assert.deepEqual(f.saved,prior);
 }
});

test('coincident saved camera and range do not imply attachment to an inspected annotation',()=>{
 const f=fixture();f.saved.range={start:4,end:10};f.saved.view.center=107;f.append({id:'move',type:'updateAnnotation',payload:{id:'note',anchor:{kind:'interval',start:16,end:22}}});const result=recoverResumeTarget(f.saved,f.work());assert.equal(result.status,'resolved');assert.deepEqual(result.range,{start:4,end:10});assert.equal(result.view.center,107);assert.deepEqual([result.selected.start,result.selected.end],[116,122]);
});

test('canonical annotation identity replaces stale picked source hints rather than mixing project and reference metadata',()=>{
 const f=fixture();Object.assign(f.saved.selected,{domain:'reference',genome:'hg19',chrom:'chr9',start:9000,end:9010,anchor:{domain:'reference',assembly:'hg19',contig:'chr9',start:9000,end:9010},referenceAnchor:{domain:'reference',assembly:'hg19',contig:'chr9',start:9000,end:9010},displayAnchor:{domain:'project',start:30,end:35},resumeMapping:{status:'stale'}});
 const result=recoverResumeTarget(f.saved,f.work());assert.equal(result.status,'resolved');assert.equal(result.selected.domain,'project');assert.deepEqual([result.selected.genome,result.selected.chrom,result.selected.start,result.selected.end],['hg38','chr1',104,110]);assert.deepEqual(result.selected.anchor,f.work().state.annotations[0].anchor);assert.equal(result.selected.referenceAnchor,undefined);assert.equal(result.selected.displayAnchor,undefined);assert.equal(result.selected.resumeMapping,undefined);assert.deepEqual(result.range,f.saved.range);assert.deepEqual(result.view,f.saved.view);
});

test('removed, deleted-target, malformed, foreign and historically absent annotation identities resume unresolved with prior context',()=>{
 for(const change of ['remove','delete-target','foreign','malformed','missing','historically-absent']){
  const f=fixture();
  if(change==='remove')f.append({id:'remove',type:'removeAnnotation',payload:{id:'note'}});
  if(change==='delete-target')f.append({id:'delete',type:'edit',payload:{start:4,end:10,sequence:''}});
  if(change==='foreign')f.saved.selected.inspectionTarget.workspaceId='other';
  if(change==='malformed')f.saved.selected.inspectionTarget.annotationId=null;
  if(change==='missing')f.saved.selected.inspectionTarget.annotationId='missing';
  if(change==='historically-absent'){f.saved.revision=1;}
  const prior=structuredClone(f.saved),result=recoverResumeTarget(f.saved,f.work());assert.equal(result.status,'unresolved',change);assert.deepEqual(result.priorContext.selected,prior.selected);assert.deepEqual(result.priorContext.view,prior.view);assert.deepEqual(f.saved,prior);
 }
});

test('reference annotation resume retains immutable source coordinates and independent project range',()=>{
 const f=fixture({reference:true}),anchor=structuredClone(f.work().state.annotations[0].anchor);f.append({id:'insert',type:'edit',payload:{start:0,end:0,sequence:'TT'}});const work=f.work(),before=structuredClone(work),result=recoverResumeTarget(f.saved,work);assert.equal(result.status,'resolved');assert.deepEqual(result.selected.anchor,anchor);assert.deepEqual([result.selected.genome,result.selected.chrom,result.selected.start,result.selected.end],['hg38','chr2',1000,1010]);assert.deepEqual(result.range,{start:22,end:26});assert.equal(result.view.center,133);assert.deepEqual(work,before);
});

test('disjoint canonical annotation coverage survives resume without filling its unmapped gap',()=>{
 const f=fixture();f.saved.range={start:25,end:27};f.append({id:'replace',type:'edit',payload:{start:6,end:7,sequence:'TT'}});const work=f.work(),canonical=work.state.annotations[0],inspection=resolveAnnotationInspection(markAnnotationInspection(canonical,'w'),{workspaceId:'w',documentState:work.state});assert.equal(inspection.status,'active');assert.ok(inspection.fragments.length>1);const result=recoverResumeTarget(f.saved,work);assert.equal(result.status,'resolved');assert.deepEqual(result.selected.anchor,canonical.anchor);assert.deepEqual(resolveAnnotationInspection(result.selected,{workspaceId:'w',documentState:work.state}).fragments,inspection.fragments);assert.deepEqual(result.range,{start:26,end:28});
});
