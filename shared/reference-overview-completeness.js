/** Validates provider metadata only. Authority still requires a native scoped source receipt. */
export function validateReferenceOverviewCompleteness(value){
 const source=value.sourceCompleteness,display=value.displayCompleteness;
 if(source!==undefined){
  const counts=['returned','accepted','invalid','clipped'];
  if(!source||source.scope!=='current-provider-response'||!['complete','partial','unavailable'].includes(source.status)||counts.some(key=>!Number.isSafeInteger(source[key])||source[key]<0)||source.returned!==source.accepted+source.invalid||source.clipped>source.accepted||typeof source.responseShapeKnown!=='boolean'||typeof source.providerLimitReached!=='boolean'||typeof source.complete!=='boolean')throw Error('Reference gene source completeness metadata is invalid.');
  const complete=source.responseShapeKnown&&!source.providerLimitReached&&source.invalid===0&&source.clipped===0;
  if(source.complete!==complete||source.status!==(!source.responseShapeKnown?'unavailable':complete?'complete':'partial')||!source.responseShapeKnown&&source.returned!==0)throw Error('Reference gene source completeness contradicts its observations.');
 }
 if(display!==undefined&&(!display||display.scope!=='named-gene-geometry'||!['suppliedRegions','displayedRegions','undisplayedRegions'].every(key=>Number.isSafeInteger(display[key])&&display[key]>=0)||display.suppliedRegions!==value.geneCount||display.displayedRegions!==value.genes.length||display.suppliedRegions!==display.displayedRegions+display.undisplayedRegions||display.complete!==(display.undisplayedRegions===0)))throw Error('Reference gene display completeness metadata is invalid.');
 if(value.sourceVersion!==undefined&&value.sourceVersion!==null&&(typeof value.sourceVersion!=='string'||!value.sourceVersion.trim()||value.sourceVersion.length>4096))throw Error('Reference gene source version metadata is invalid.');
 if(value.versionStatus!==undefined&&value.versionStatus!==(typeof value.sourceVersion==='string'?'consistent':'unverified'))throw Error('Reference gene source version qualification is invalid.');
 if(value.immutableSnapshot!==undefined&&value.immutableSnapshot!==false)throw Error('Reference table update time does not establish an immutable snapshot.');
 const meaning=typeof value.sourceVersion==='string'?'Provider-reported UCSC table update time; not an immutable snapshot identifier.':'No provider table update time was supplied.';
 if(value.sourceVersionMeaning!==undefined&&value.sourceVersionMeaning!==meaning)throw Error('Reference table update time qualification is invalid.');
 return value;
}
