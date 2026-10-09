/** Explicit gapped alignment only; does not infer an alignment from similarity %. */
export function validateProteinAlignment({querySequence,targetSequence,hsp}){
  const fail=reason=>({status:'unresolved',reason,pairs:[]});
  if(typeof querySequence!=='string'||typeof targetSequence!=='string'||querySequence.length>10000||targetSequence.length>100000||/[^ACDEFGHIKLMNPQRSTVWY]/.test(querySequence+targetSequence))return fail('Pinned unambiguous query and target protein sequences are required.');
  if(!hsp||hsp.status==='unresolved'||typeof hsp.queryAligned!=='string'||typeof hsp.targetAligned!=='string'||hsp.queryAligned.length!==hsp.targetAligned.length||!hsp.queryAligned.length||hsp.queryAligned.length>20000||/[^ACDEFGHIKLMNPQRSTVWY-]/.test(hsp.queryAligned+hsp.targetAligned))return fail('Complete explicit gapped alignment strings are required.');
  for(const [side,sequence] of [['query',querySequence],['target',targetSequence]]){const start=hsp[side+'Start'],end=hsp[side+'End'];if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<1||end<start||end>sequence.length||hsp[side+'Aligned'].replaceAll('-','')!==sequence.slice(start-1,end))return fail('Alignment coordinates or residues do not match the pinned protein sequences.');}
  const pairs=[],queryGaps=[],targetGaps=[];let query=hsp.queryStart,target=hsp.targetStart;
  for(let column=0;column<hsp.queryAligned.length;column++){const a=hsp.queryAligned[column],b=hsp.targetAligned[column];if(a==='-'&&b==='-')return fail('Double-gap alignment columns are invalid.');if(a==='-')queryGaps.push({targetIndex:target,column});else if(b==='-')targetGaps.push({queryIndex:query,column});else pairs.push({queryIndex:query,targetIndex:target,queryAminoAcid:a,targetAminoAcid:b,identical:a===b});if(a!=='-')query++;if(b!=='-')target++;}
  return {status:'ready',pairs,queryGaps,targetGaps,queryCoverage:{start:hsp.queryStart,end:hsp.queryEnd,length:querySequence.length},targetCoverage:{start:hsp.targetStart,end:hsp.targetEnd,length:targetSequence.length},method:'Explicit source alignment; no functional equivalence inferred'};
}

/** BLAST plain-text HSP parser; every wrapped Query/Sbjct block is verified. */
export function parseGappedProteinHsps(block){
  return block.split(/(?=\bScore\s*=)/).filter(part=>/^Score\s*=/.test(part.trim())).slice(0,100).map((part,index)=>{
    const rows=[...part.matchAll(/^\s*(Query|Sbjct)\s+(\d+)\s+([A-Za-z*-]+)\s+(\d+)\s*$/gm)];let pending=null,queryAligned='',targetAligned='',queryStart,targetStart,queryEnd,targetEnd;
    for(const row of rows){const start=Number(row[2]),end=Number(row[4]),text=row[3].toUpperCase();if(end-start+1!==text.replaceAll('-','').length)return {id:index,status:'unresolved',reason:'HSP row coordinates disagree with residues.'};
      if(row[1]==='Query'){if(pending||queryEnd!=null&&start!==queryEnd+1)return {id:index,status:'unresolved',reason:'Discontinuous or incomplete query rows.'};pending=text;queryStart??=start;queryEnd=end;queryAligned+=text;}
      else{if(!pending||pending.length!==text.length||targetEnd!=null&&start!==targetEnd+1)return {id:index,status:'unresolved',reason:'Discontinuous or incomplete subject rows.'};targetStart??=start;targetEnd=end;targetAligned+=text;pending=null;}}
    return rows.length&&!pending&&queryAligned.length===targetAligned.length?{id:index,status:'parsed',queryStart,queryEnd,targetStart,targetEnd,queryAligned,targetAligned,source:'EMBL-EBI NCBI BLASTP plain-text HSP',version:'biolens-hsp-parser-1'}:{id:index,status:'unresolved',reason:'No complete gapped alignment rows in HSP.'};
  });
}
