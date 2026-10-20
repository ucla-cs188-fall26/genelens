/** Shared presentation copy only; tool identity and command authority are unchanged. */
const labels=Object.freeze({select:'Selecting DNA · base snap',highlight:'Highlight interval',pin:'Pin between bases',text:'Anchored text',draw:'Free-form annotation','view-sketch':'View sketch (camera attached)'});
export const sceneToolLabel=mode=>typeof mode==='string'&&Object.hasOwn(labels,mode)?labels[mode]:'Object Mode';
