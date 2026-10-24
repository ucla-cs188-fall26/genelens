/** Physical controls snapshot only; not saved view or scientific source data. */
export function cameraGesturePose(control){
 const position=control?.object?.position?.toArray?.(),target=control?.target?.toArray?.();
 if(![position,target].every(vector=>Array.isArray(vector)&&vector.length===3&&vector.every(Number.isFinite)))return null;
 return Object.freeze({control,position:Object.freeze([...position]),target:Object.freeze([...target])});
}
export function sameCameraGesturePose(first,second){
 return !!first&&!!second&&first.control===second.control&&first.position.every((value,index)=>Object.is(value,second.position[index]))&&first.target.every((value,index)=>Object.is(value,second.target[index]));
}
