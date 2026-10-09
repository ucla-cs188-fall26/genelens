const changesDNA=new Set(['edit','batch','load','restore','undo','redo']);
const sameEdit=(a,b)=>a&&b&&a.start===b.start&&a.end===b.end&&a.sequence===b.sequence;
export function recoverAcknowledgedDraft({journal,events=[],authoritative,currentSource}){
  const fail=reason=>({status:'conflict',reason,remaining:[]});
  if(!journal||typeof journal.baseSequence!=='string'||!Number.isSafeInteger(journal.baseRevision)||!Array.isArray(journal.operations)||!journal.operations.length)return fail('Exact operation acknowledgment history is unavailable.');
  if(currentSource&&(!journal.source||['genome','chrom','start'].some(key=>journal.source[key]!==currentSource[key])))return fail('Draft source locus no longer matches the editable construct.');
  const operations=journal.operations;if(new Set(operations.map(operation=>operation.id)).size!==operations.length)return fail('Draft operation identities are duplicated.');
  let intended=journal.baseSequence;
  for(const operation of operations){const p=operation.payload;if(!operation.id||operation.expectedSequence!==intended||!p||!Number.isInteger(p.start)||!Number.isInteger(p.end)||p.start<0||p.end<p.start||p.end>intended.length||typeof p.sequence!=='string')return fail('Draft operation chain is inconsistent.');intended=intended.slice(0,p.start)+p.sequence+intended.slice(p.end);if(operation.nextSequence!==intended)return fail('Draft checkpoint disagrees with its operation.');}
  let count=0,current=journal.baseSequence;
  for(const event of events.filter(event=>event.revision>journal.baseRevision).sort((a,b)=>a.revision-b.revision)){
    if(!changesDNA.has(event.type))continue;
    const operation=operations[count];if(event.type!=='edit'||!operation||event.id!==operation.id||!sameEdit(event.payload,operation.payload))return fail('Another DNA operation intervened, or acknowledgment does not match this draft.');current=operation.nextSequence;count++;
  }
  if(current!==authoritative)return fail('Acknowledged operation prefix does not explain the current DNA.');
  return {status:'ready',acknowledged:count,remaining:operations.slice(count),intendedSequence:intended,currentSequence:current};
}
