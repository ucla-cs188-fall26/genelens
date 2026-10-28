import {humanSequenceTarget} from './human-sequence-target.js';
/** Display only. Callers declare the producer's coordinate domain; no callback,
 * source record, native result or exported schema is changed or inferred. */
export function analysisCoordinatePresentation(record,{source,coordinates='sequence-local',domain=source?.domain}={}){
 const transcript=coordinates==='transcript',absolute=coordinates==='absolute',offset=transcript||absolute?0:Number.isSafeInteger(source?.start)&&source.start>=0?source.start:null;
 const knownDomain=domain==='reference'?'Reference':domain==='project'?'Working project':'Source';
 const location=[source?.genome,source?.chrom].filter(value=>typeof value==='string'&&value).join(' ');
 const prefix=transcript?'Spliced transcript':offset===null?'Sequence-local':`${knownDomain}${location?' '+location:''}`;
 const one=interval=>humanSequenceTarget(interval?.start,interval?.end,{offset:offset??0})?.label??null;
 const circular=record?.wrapsOrigin===true,parts=circular&&Array.isArray(record.segments)?record.segments.map(one):null;
 const target=circular?(parts?.length&&parts.every(Boolean)?parts.join(' + '):null):one(record);
 const label=target?`${prefix} ${target}${circular?' (crosses origin)':''}`:`${prefix} coordinates unavailable`;
 const nativeInterval=interval=>`[${String(interval?.start)}, ${String(interval?.end)})`;
 const native=`${transcript?'Transcript-local':absolute?'Absolute '+String(domain??'unrecorded'):'Sequence-local'} zero-based, end-exclusive ${nativeInterval(record)}${circular?'; original origin-crossing segments '+(Array.isArray(record.segments)?record.segments.map(nativeInterval).join(' + '):'not recorded'):''}${!transcript&&!absolute?`; original source offset ${source?.start===undefined?'not recorded':String(source.start)}`:''}.`;
 return Object.freeze({label,native,available:!!target});
}
