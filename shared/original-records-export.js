// Preserve every retained occurrence and unknown field, with the original
// summary kept separate so its attached original array is not duplicated.
export function serializeRetainedOriginalRecords(selection,records){
 if(!Array.isArray(records)||selection?.details?.aggregation?.originalFeatures!==records)throw Error('The original observed-record selection is unavailable.');
 const {originalFeatures,...aggregation}=selection.details.aggregation;
 const summary={...selection,details:{...selection.details,aggregation}};
 return JSON.stringify({summary,originalRecords:records},null,2);
}
