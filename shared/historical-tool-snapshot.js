/** Replay reads only records present at the supplied historical revision. */
export function historicalToolSnapshot(records,kind,selectedId=null){
  const available=(records||[]).filter(record=>record?.kind===kind);
  const record=available.find(item=>item.id===selectedId)||available.at(-1)||null;
  if(!record)return {record:null,input:{},result:null,manifest:null,source:null};
  const source=record.manifest?.source;
  return {record,input:record.input??record.manifest?.inputs??{},result:record.result??null,
    manifest:record.manifest??null,source:source?{genome:source.assembly,chrom:source.contig,start:source.start0,sequence:source.sequence,reference:source.sequence}:null};
}
export function historicalPanelScope(panel,readOnly,revision,records=[]){
  return readOnly?`${panel}:replay:${Number.isSafeInteger(revision)?revision:JSON.stringify(records.map(record=>record.id))}`:panel;
}
