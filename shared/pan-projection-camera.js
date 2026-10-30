import {Camera,PerspectiveCamera,OrthographicCamera} from 'three';

// Same numeric state used by the original clone/lookAt/projection path.
// A temporary projection camera has no scene metadata or descendants.
// Preserve unproven custom-camera clone behavior via the original fallback;
// this utility neither admits payloads nor grants source authority.
export function clonePanProjectionCamera(source){
 if(source.clone!==Camera.prototype.clone||source.constructor!==PerspectiveCamera&&source.constructor!==OrthographicCamera)return source.clone();
 const perspective=source.constructor===PerspectiveCamera,camera=new Camera();camera.up.copy(source.up);camera.position.copy(source.position);camera.rotation.order=source.rotation.order;camera.quaternion.copy(source.quaternion);camera.scale.copy(source.scale);camera.matrix.copy(source.matrix);camera.matrixWorld.copy(source.matrixWorld);camera.matrixAutoUpdate=source.matrixAutoUpdate;camera.matrixWorldAutoUpdate=source.matrixWorldAutoUpdate;camera.matrixWorldNeedsUpdate=source.matrixWorldNeedsUpdate;camera.matrixWorldInverse.copy(source.matrixWorldInverse);camera.projectionMatrix.copy(source.projectionMatrix);camera.projectionMatrixInverse.copy(source.projectionMatrixInverse);camera.coordinateSystem=source.coordinateSystem;camera.isPerspectiveCamera=perspective?true:undefined;camera.isOrthographicCamera=perspective?undefined:true;camera.near=source.near;camera.far=source.far;return camera;
}
