import {expect} from '@playwright/test';
import {presentationBudgets} from '../../shared/adaptive-presentation.js';
import {semanticDetail} from '../../src/scene-targets.js';
import * as THREE from 'three';

// Read-only diagnostic producer: never changes camera, selection or geometry.
export async function inspectSequencePoint(canvas,point){
 return canvas.evaluate((node,point)=>{const detail={point,inspectGeometry:true};node.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot;},point);
}
export async function sequenceScreenPoint(canvas,snapshot){
 expect(snapshot?.projected?.every(Number.isFinite)).toBe(true);
 const box=await canvas.boundingBox();expect(box).toBeTruthy();
 const point={x:box.x+(snapshot.projected[0]+1)*box.width/2,y:box.y+(1-snapshot.projected[1])*box.height/2};
 expect(snapshot.projected[2]).toBeGreaterThanOrEqual(-1);expect(snapshot.projected[2]).toBeLessThanOrEqual(1);
 for(const value of snapshot.projected.slice(0,2)){expect(value).toBeGreaterThanOrEqual(-1);expect(value).toBeLessThanOrEqual(1);}
 expect(await canvas.evaluate((node,p)=>document.elementFromPoint(p.x,p.y)===node,point),'Native contact must reach canvas, not an overlaid control').toBe(true);
 return point;
}
function declaredSequenceHit(snapshot,state,expectedOffset,expectedInstanceId){
 const geometry=snapshot?.geometry;
 if(!geometry||geometry.truncated||geometry.hits.length!==geometry.total)return null;
 // Ordinary inspection gives a nearer evidence target priority. Never replace
 // the intended DNA contact with a convenient evidence/annotation hit.
 const hit=geometry.hits.find(hit=>hit.genomicTarget);
 if(hit?.genomicTarget!=='sequence'||hit.type!=='Mesh'||!Number.isInteger(hit.instanceId)||hit.instanceId!==expectedInstanceId)return null;
 const coordinate=state.view.center+hit.point[0]/22*state.view.span;
 return Math.floor(coordinate-state.start)===expectedOffset?hit:null;
}
export async function findVisibleSequenceContact(page,state,nearCoordinate=state.view.center){
 const canvas=page.locator('.scene canvas');await expect(canvas).toHaveAttribute('data-interaction-ready','true');
 const view=state.view,detail=semanticDetail(view.span),min=view.center-view.span/2,max=view.center+view.span/2;
 expect(view.geneView||false).toBe(false);expect(view.strand||'+').toBe('+');expect(detail.skeleton).toBe(false);
 const detailed=detail.detailed&&view.span<=180,radial=Math.min(1,72/view.span);
 const counts=[...new Set(Object.values(presentationBudgets).map(budget=>Math.min(detailed?180:Math.min(180,budget.geometrySamples),detailed?Math.ceil(max)-Math.ceil(min):Math.ceil(view.span))))];
 for(const count of counts){
  const step=view.span/(count-1),middle=Math.round(detailed?nearCoordinate-Math.ceil(min)-.5:(nearCoordinate-min)/step);
  for(const offset of [0,-1,1,-2,2,-3,3])for(const sign of [1,-1]){
   const index=middle+offset;if(index<0||index>=count)continue;
   const coordinate=detailed?Math.ceil(min)+index+.5:min+index*step,expectedOffset=Math.floor(coordinate-state.start);
   if(expectedOffset<0||expectedOffset>=state.sequence.length)continue;
   const x=(coordinate-view.center)/view.span*22,angle=coordinate/10.5*Math.PI*2;
   // Centers of actual half-bond cylinders from Molecule/BasePairs; not the
   // infinite drag plane or an injected hit. Read-only raycast must confirm it.
   const worldPoint=[x,sign*(detail.labels?1.15:Math.cos(angle)*1.15*radial)/2,sign*(detail.labels?0:Math.sin(angle)*1.15*radial)/2];
   const snapshot=await inspectSequencePoint(canvas,worldPoint);
   const expectedInstanceId=index*2+(sign<0?1:0);
   if(!declaredSequenceHit(snapshot,state,expectedOffset,expectedInstanceId))continue;
   const point=await sequenceScreenPoint(canvas,snapshot);
   return {worldPoint,expectedOffset,expectedInstanceId,candidate:{index,count,sign},snapshot,point,scope:{genome:state.genome,chrom:state.chrom,start:state.start,sequence:state.sequence,center:view.center,span:view.span}};
  }
 }
 throw Error('No real visible sequence half-bond at the known fixture sample candidates; do not fall back to blank-space selection.');
}
export async function refreshVisibleSequenceContact(page,state,contact){
 expect({genome:state.genome,chrom:state.chrom,start:state.start,sequence:state.sequence,center:state.view.center,span:state.view.span}).toEqual(contact.scope);
 const canvas=page.locator('.scene canvas'),snapshot=await inspectSequencePoint(canvas,contact.worldPoint);
 expect(declaredSequenceHit(snapshot,state,contact.expectedOffset,contact.expectedInstanceId),'The SAME captured fixture point must still intersect its original declared DNA instance and base').toBeTruthy();
 return {...contact,snapshot,point:await sequenceScreenPoint(canvas,snapshot)};
}
export async function dragVisibleSequenceRange(page,read,{cancel=false,whileHeld}={}){
 const state=(await read()).state;
 const first=await findVisibleSequenceContact(page,state,state.view.center-state.view.span*.15);
 const last=await findVisibleSequenceContact(page,state,state.view.center+state.view.span*.15);
 const start=await refreshVisibleSequenceContact(page,state,first),end=await refreshVisibleSequenceContact(page,state,last);
 const hit=declaredSequenceHit(start.snapshot,state,start.expectedOffset,start.expectedInstanceId),normal=new THREE.Vector3(0,0,-1).applyQuaternion(new THREE.Quaternion(...start.snapshot.quaternion));normal.x=0;normal.normalize();
 const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,new THREE.Vector3(...hit.point)),origin=new THREE.Vector3(...end.snapshot.position),direction=new THREE.Vector3(...end.worldPoint).sub(origin).normalize(),projectedEnd=new THREE.Ray(origin,direction).intersectPlane(plane,new THREE.Vector3());
 expect(projectedEnd,'Captured endpoint must reach the original camera-facing drag plane').toBeTruthy();
 expect(Math.floor(state.view.center+projectedEnd.x/22*state.view.span-state.start),'Endpoint mesh projection must retain its independently declared base on the INITIAL capture plane').toBe(last.expectedOffset);
 await page.mouse.move(start.point.x,start.point.y);await page.mouse.down();
 try{await page.mouse.move(end.point.x,end.point.y,{steps:12});if(whileHeld)await whileHeld({state,first,last,start,end});if(cancel)await page.keyboard.press('Escape');}finally{await page.mouse.up();}
 return {first:start,last:end,expectedRange:[Math.min(first.expectedOffset,last.expectedOffset),Math.max(first.expectedOffset,last.expectedOffset)+1]};
}
