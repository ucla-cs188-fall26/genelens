// Presentation only. Provider status and provenance never grant mutation authority.
export function presentWorkspaceActivity(snapshot={}) {
  const string=value=>typeof value==='string'&&value.length?value:null;
  const rows=[];
  for(const kind of ['models','jobs','similarity','computations']) {
    for(const record of Array.isArray(snapshot[kind])?snapshot[kind]:[]) {
      if(!record||!string(record.id))continue;
      const source=record.sourceContext??record.input?.sourceContext;
      const revision=source?.sequenceRevision??record.sequenceRevision;
      rows.push({key:JSON.stringify([kind,record.id]),kind,id:record.id,
        label:string(record.input?.name)||string(record.name)||string(record.baseModel)||string(record.action)||`${kind==='similarity'?'Protein similarity':kind==='jobs'?'Structure job':kind==='models'?'Model job':'Computation'} ${record.id}`,
        status:string(record.status)||'Unknown',owner:string(record.userId)||string(record.owner),
        inputRevision:Number.isSafeInteger(revision)&&revision>=0||typeof revision==='string'&&revision.trim().length>0?revision:null,
        source:string(source?.sourceId)||string(source?.source)||null,
        startedAt:record.startedAt??null,createdAt:record.createdAt??null,
        cancellation:string(record.cancellation?.status),canCancel:false});
    }
  }
  return {rows,monitorStatus:typeof snapshot.status==='string'?snapshot.status:'Unknown',error:typeof snapshot.error==='string'?snapshot.error:null};
}
