// Controlled transport only: retain fixture biological fields while supplying
// the canonical anchor/provenance required by the actual production decoder.
export function canonicalWireRows(input,rows,version='v1',fetchedAt='2026-10-22T00:00:00Z'){
 const url=new URL(input,'http://fixture'),start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end')),id=url.searchParams.get('id'),assembly=url.searchParams.get('genome'),chrom=url.searchParams.get('chrom');
 const origin={start,end,sourceVersion:version,fetchedAt};
 return rows.map(row=>({...row,strand:row.strand||'.',details:row.details||{fixtureId:row.id},anchor:{...row.anchor,kind:row.start===row.end?'boundary':'interval',assembly,contig:chrom,start0:row.start,end0:row.end,coordinateDomain:'reference',revision:version??'reference',strand:row.strand||'.',sample:null},provenance:{...row.provenance,source:'UCSC',track:id,sample:null,sourceVersion:version||'not supplied',fetchedAt,retrievals:[origin]}}));
}
export function evidenceWireResponse(input,data,{sourceTrack=null,sample=null,snapshotId=null,pageMetadata=null}={}){
 const url=new URL(input,'http://fixture'),start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end')),id=url.searchParams.get('id'),version=data.sourceVersion??null,fetchedAt=data.fetchedAt||'2026-10-22T00:00:00Z';
 if(!Array.isArray(data.features))return new Response('invalid evidence\n',{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':'fixture'}});
 const features=canonicalWireRows(input,data.features,version,fetchedAt).map(row=>({...row,anchor:{...row.anchor,sample},provenance:{...row.provenance,sample}})),origin={start,end,sourceVersion:version,fetchedAt};
 const common={schema:'biolens-evidence-progress/1',streamId:'fixture',source:{assembly:url.searchParams.get('genome'),source:'UCSC',hubUrl:url.searchParams.get('hubUrl'),catalogId:id,sourceTrack:sourceTrack||id,sample,snapshotId},chrom:url.searchParams.get('chrom'),start,end,requestedSourceVersion:null};
 const page={...common,seq:0,type:'page',page:{...pageMetadata,start,end,depth:0,features,returnedRows:features.length,truncated:false,sourceVersion:version,fetchedAt,rowProvenance:features.map(()=>origin)}};
 const terminal={...common,seq:1,type:'complete',snapshot:{...data,features,status:features.length?'ready':'empty',truncated:false,sourceVersion:version,sourceVersions:version?[version]:[],versionStatus:version?'consistent':'unverified',retrievals:[origin],completeness:{complete:true,returned:features.length}}};
 return new Response(JSON.stringify(page)+'\n'+JSON.stringify(terminal)+'\n',{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':'fixture'}});
}
