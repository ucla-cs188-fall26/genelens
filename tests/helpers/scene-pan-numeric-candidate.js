// UNACTIVATED differential candidate. No source authority or payload registrar.
import {Camera,PerspectiveCamera,OrthographicCamera,Vector3} from 'three';
import {originalReadScenePan} from './scene-pan-original.js';
export function numericPanCamera(source){
 if(source.clone!==Camera.prototype.clone||source.constructor!==PerspectiveCamera&&source.constructor!==OrthographicCamera)return source.clone();
 const perspective=source.constructor===PerspectiveCamera,camera=new Camera();camera.up.copy(source.up);camera.position.copy(source.position);camera.rotation.order=source.rotation.order;camera.quaternion.copy(source.quaternion);camera.scale.copy(source.scale);camera.matrix.copy(source.matrix);camera.matrixWorld.copy(source.matrixWorld);camera.matrixAutoUpdate=source.matrixAutoUpdate;camera.matrixWorldAutoUpdate=source.matrixWorldAutoUpdate;camera.matrixWorldNeedsUpdate=source.matrixWorldNeedsUpdate;camera.matrixWorldInverse.copy(source.matrixWorldInverse);camera.projectionMatrix.copy(source.projectionMatrix);camera.projectionMatrixInverse.copy(source.projectionMatrixInverse);camera.coordinateSystem=source.coordinateSystem;camera.isPerspectiveCamera=perspective?true:undefined;camera.isOrthographicCamera=perspective?undefined:true;camera.near=source.near;camera.far=source.far;return camera;
}
export function candidateReadScenePan(camera,rectangle,from,to,options){
 const override=options?.cameraOverride;if(!(override?.position?.length===3&&override?.target?.length===3&&[...override.position,...override.target].every(Number.isFinite)))return originalReadScenePan(camera,rectangle,from,to,options);
 const sampled=numericPanCamera(camera);sampled.position.fromArray(override.position);sampled.lookAt(new Vector3().fromArray(override.target));sampled.updateMatrixWorld();return originalReadScenePan(sampled,rectangle,from,to,{...options,cameraOverride:undefined,target:override.target});
}
