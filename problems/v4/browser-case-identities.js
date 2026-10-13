// A discovery manifest is an identity census, not pass evidence.
export function browserCaseIdentities(report,{manifest=false}={}) {
 if(!report||!Array.isArray(report.suites))throw Error('Browser identity report requires a suites array.');
 if(manifest&&(!Array.isArray(report.errors)||report.errors.length))throw Error('Discovery manifest requires an empty errors array.');
 const cases=[];
 function walk(suite,path=[]){
  if(!suite||typeof suite!=='object'||Array.isArray(suite))throw Error('Malformed browser suite.');
  if(suite.title!==undefined&&typeof suite.title!=='string')throw Error('Malformed browser suite title.');
  const next=suite.title?[...path,suite.title]:path;
  for(const field of ['specs','suites'])if(suite[field]!==undefined&&!Array.isArray(suite[field]))throw Error('Malformed browser suite '+field+'.');
  for(const spec of suite.specs||[]){
   if(!spec||typeof spec.file!=='string'||!spec.file.trim()||typeof spec.title!=='string'||!spec.title.trim()||!Array.isArray(spec.tests)||!spec.tests.length)throw Error('Malformed browser case specification.');
   if(spec.id!==undefined&&(typeof spec.id!=='string'||!spec.id.trim()))throw Error('Malformed browser spec ID.');
   for(const test of spec.tests){
    if(!test||typeof test.projectName!=='string')throw Error('Malformed browser case project name.');
    const id=spec.id===undefined?JSON.stringify(['title-path',spec.file.replaceAll('\\','/'),next,spec.title,test.projectName]):JSON.stringify(['spec-id',spec.id,test.projectName]);
    cases.push({id,test});
   }
  }
  for(const nested of suite.suites||[])walk(nested,next);
 }
 walk(report);
 if(manifest){
  if(!cases.length)throw Error('Discovery manifest contains no cases.');
  const ids=new Set();for(const item of cases){if(ids.has(item.id))throw Error('Discovery manifest contains duplicate identity: '+item.id);ids.add(item.id);}
 }
 return cases;
}

export function compareBrowserCaseIdentities(expected,observed){
 const wanted=new Set(expected.map(item=>item.id)),seen=new Set(observed.map(item=>item.id));
 return {missingCaseIds:[...wanted].filter(id=>!seen.has(id)),unexpectedCaseIds:[...seen].filter(id=>!wanted.has(id))};
}
