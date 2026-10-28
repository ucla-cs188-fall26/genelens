import {humanSequenceTarget} from './human-sequence-target.js';
const supplied=value=>value===null?'null':value===undefined?'not recorded':typeof value==='string'||typeof value==='number'?String(value):'inspect original JSON';
/** Declared source display only. Metadata is never a scientific/currentness capability. */
export function originalRecordCoordinatePresentation(record){
 const anchor=record?.anchor,known=record?.provenance?.coordinateConvention==='0-based-half-open'&&anchor?.coordinateDomain==='reference'&&['interval','boundary'].includes(anchor.kind)&&typeof anchor.assembly==='string'&&!!anchor.assembly&&typeof anchor.contig==='string'&&!!anchor.contig&&anchor.start0===record.start&&anchor.end0===record.end&&(anchor.kind==='boundary'?record.start===record.end:record.end>record.start),target=known?humanSequenceTarget(anchor.start0,anchor.end0):null;
 return Object.freeze({label:target?`Declared source ${anchor.assembly} ${anchor.contig} ${target.label}`:'Supplied coordinate convention not interpreted',native:target?`Native zero-based, end-exclusive [${supplied(record.start)}, ${supplied(record.end)}).`:`Supplied start ${supplied(record?.start)}; end ${supplied(record?.end)}. Original coordinate convention is not interpreted.`});
}
