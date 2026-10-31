import {Raycaster,Vector2,Vector3,Matrix4} from 'three';
export const CAMERA_SNAPSHOT_EVENT='biolens:camera-snapshot';
function multiply(matrix,vector){return [0,1,2,3].map(row=>vector.reduce((sum,value,column)=>sum+matrix[column*4+row]*value,0));}
/** Demand-only diagnostics. Reads existing matrices; never updates camera state. */
export function attachCameraSnapshot(canvas,read){
  const listener=event=>{
    const detail=event.detail,point=detail?.point;
    if(!detail||typeof detail!=='object'||!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite))return;
    const {camera,target,renderer,scene,navigationMeasurement}=read();if(!camera)return;
    const projectionMatrix=Array.from(camera.projectionMatrix.elements),matrixWorldInverse=Array.from(camera.matrixWorldInverse.elements);
    const clip=multiply(projectionMatrix,multiply(matrixWorldInverse,[...point,1]));
    const projected=clip[3]!==0?clip.slice(0,3).map(value=>value/clip[3]):null;
    const viewOffset=camera.view?Object.freeze({...camera.view}):null;
    const resources=renderer?.info?Object.freeze({geometries:renderer.info.memory?.geometries,textures:renderer.info.memory?.textures,programs:renderer.info.programs?.length}):null;
    let geometry,sequenceSamples;
    let navigationReadiness;
    if(detail.inspectNavigationReadiness===true){let ready=false;try{ready=navigationMeasurement?.isBaseReady?.()===true;}catch{}navigationReadiness=Object.freeze({ready});}
    if(detail.inspectSequenceSamples===true&&scene){
      const samples=[],matrix=new Matrix4(),position=new Vector3();let totalInstances=0,inspectedInstances=0;
      scene.traverse(object=>{
        if(!object.isInstancedMesh||object.userData.diagnosticRole!=='sequence-half-bond'||typeof object.userData.readSequenceSample!=='function'||!Number.isSafeInteger(object.count)||object.count<1)return;
        for(let node=object;node;node=node.parent)if(!node.visible)return;
        totalInstances+=object.count;const middle=Math.floor(object.count/4)*2;
        for(const offset of [0,-2,2,-4,4,-6,6]){const instanceId=middle+offset;if(instanceId<0||instanceId>=object.count||samples.length>=32)continue;inspectedInstances++;let declared;try{declared=object.userData.readSequenceSample(instanceId);}catch{continue;}if(declared?.isCurrent!==true||!Number.isFinite(declared.coordinate))continue;object.getMatrixAt(instanceId,matrix);position.setFromMatrixPosition(matrix).applyMatrix4(object.matrixWorld);if(!position.toArray().every(Number.isFinite))continue;samples.push(Object.freeze({uuid:object.uuid,type:object.type,instanceId,coordinate:declared.coordinate,isCurrent:true,point:Object.freeze(position.toArray())}));}
      });
      sequenceSamples=Object.freeze({policy:'current-center-neighbor-half-bonds',totalInstances,inspectedInstances,omittedInstances:Math.max(0,totalInstances-inspectedInstances),samples:Object.freeze(samples)});
    }
    if(detail.inspectGeometry===true&&scene&&projected?.every(Number.isFinite)){
      // Use the same THREE raycast implementations as pointer picking. They may
      // initialize lazy bounding caches; no camera or scientific state is changed.
      const raycaster=new Raycaster();raycaster.setFromCamera(new Vector2(projected[0],projected[1]),camera);
      const hits=raycaster.intersectObjects(scene.children,true).filter(hit=>{for(let node=hit.object;node;node=node.parent)if(!node.visible)return false;return hit.point.toArray().every(Number.isFinite);});
      const text=value=>typeof value==='string'?value.slice(0,160):null;
      geometry=Object.freeze({total:hits.length,truncated:hits.length>32,hits:Object.freeze(hits.slice(0,32).map(hit=>Object.freeze({uuid:hit.object.uuid,type:hit.object.type,instanceId:Number.isInteger(hit.instanceId)?hit.instanceId:null,genomicTarget:text(hit.object.userData.genomicTarget),diagnosticRole:text(hit.object.userData.diagnosticRole),trackId:text(hit.object.userData.trackId),recordId:text(hit.object.userData.recordIds?.[hit.instanceId]),point:Object.freeze(hit.point.toArray())})))});
    }
    detail.snapshot=Object.freeze({position:Object.freeze(camera.position.toArray()),quaternion:Object.freeze(camera.quaternion.toArray()),target:target?Object.freeze(target.toArray()):null,aspect:camera.aspect,viewOffset,projectionMatrix:Object.freeze(projectionMatrix),matrixWorldInverse:Object.freeze(matrixWorldInverse),point:Object.freeze([...point]),projected:projected?Object.freeze(projected):null,resources,...(navigationReadiness?{navigationReadiness}:{}),...(geometry?{geometry}:{}),...(sequenceSamples?{sequenceSamples}:{})});
  };
  canvas.addEventListener(CAMERA_SNAPSHOT_EVENT,listener);
  return()=>canvas.removeEventListener(CAMERA_SNAPSHOT_EVENT,listener);
}
