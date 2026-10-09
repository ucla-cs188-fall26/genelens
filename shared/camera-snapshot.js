export const CAMERA_SNAPSHOT_EVENT='biolens:camera-snapshot';
function multiply(matrix,vector){return [0,1,2,3].map(row=>vector.reduce((sum,value,column)=>sum+matrix[column*4+row]*value,0));}
/** Demand-only diagnostics. Reads existing matrices; never updates camera state. */
export function attachCameraSnapshot(canvas,read){
  const listener=event=>{
    const detail=event.detail,point=detail?.point;
    if(!detail||typeof detail!=='object'||!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite))return;
    const {camera,target,renderer}=read();if(!camera)return;
    const projectionMatrix=Array.from(camera.projectionMatrix.elements),matrixWorldInverse=Array.from(camera.matrixWorldInverse.elements);
    const clip=multiply(projectionMatrix,multiply(matrixWorldInverse,[...point,1]));
    const projected=clip[3]!==0?clip.slice(0,3).map(value=>value/clip[3]):null;
    const viewOffset=camera.view?Object.freeze({...camera.view}):null;
    const resources=renderer?.info?Object.freeze({geometries:renderer.info.memory?.geometries,textures:renderer.info.memory?.textures,programs:renderer.info.programs?.length}):null;
    detail.snapshot=Object.freeze({position:Object.freeze(camera.position.toArray()),quaternion:Object.freeze(camera.quaternion.toArray()),target:target?Object.freeze(target.toArray()):null,aspect:camera.aspect,viewOffset,projectionMatrix:Object.freeze(projectionMatrix),matrixWorldInverse:Object.freeze(matrixWorldInverse),point:Object.freeze([...point]),projected:projected?Object.freeze(projected):null,resources});
  };
  canvas.addEventListener(CAMERA_SNAPSHOT_EVENT,listener);
  return()=>canvas.removeEventListener(CAMERA_SNAPSHOT_EVENT,listener);
}
