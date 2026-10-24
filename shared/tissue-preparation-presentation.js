const keys=['budget','max_tissues','max_invasiveness','max_turnaround'];
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const has=(value,key)=>Object.hasOwn(value,key);
function dataset(value,path,provided,sourceLabel){
 if(!provided)return {status:'omitted',path:null,rows:null,count:null,sourceLabel};
 if(!Array.isArray(value))return {status:'unavailable',path,rows:null,count:null,sourceLabel};
 return {status:'supplied',path,rows:value,count:value.length,sourceLabel};
}
export function projectTissuePreparation(raw,options={}){
 try{
  const root=JSON.parse(raw);
  if(!object(root))throw Error('The original input must be a JSON object.');
  const patientShape=has(root,'patient');
  if(patientShape&&!object(root.patient))throw Error('The supplied patient container is unavailable for this preview; keep its original value in Advanced JSON.');
  if(has(root,'config')&&!object(root.config))throw Error('The supplied config container is unavailable for this preview; keep its original value in Advanced JSON.');
  const base=patientShape?root.patient:root,config=root.config||{},basePath=patientShape?['patient']:[];
  const field=key=>{
   const override=has(config,key),provided=override||has(base,key);
   return {key,provided,value:override?config[key]:base[key],path:provided?(override?['config',key]:[...basePath,key]):null,shadowedPaths:override&&has(base,key)?[[...basePath,key]]:[]};
  };
  const rowSource=key=>{const override=has(config,key);return {provided:override||has(base,key),value:override?config[key]:base[key],path:override?['config',key]:[...basePath,key]};};
  const genes=rowSource('candidate_genes'),tissues=rowSource('tissues');
  return {
   status:'ready',shape:patientShape?'patient':'flat',effectiveFields:keys.map(field),
   ...(options.additionalKeys?{additionalFields:options.additionalKeys.map(field),method:{key:'$method',provided:has(root,'method'),value:root.method,path:has(root,'method')?['method']:null,shadowedPaths:[]}}:{}),
   datasets:{
    candidateGenes:dataset(genes.value,genes.path,genes.provided,genes.provided?'USER-SUPPLIED candidate records':'Producer example genes when omitted; not materialized here'),
    tissues:dataset(tissues.value,tissues.path,tissues.provided,tissues.provided?'USER-SUPPLIED tissue records':'Producer default tissues when omitted; not materialized here'),
    expression:dataset(root.expression,['expression'],has(root,'expression'),has(root,'expression')?'USER-SUPPLIED; provenance declared by input, not independently established':'SIMULATED expression generated on explicit Run when omitted')
   },
   limitations:['Readonly preparation preview; array shape is not full row, coverage or model validation.','Experimental model only; no clinical validation; tissue observation independence is assumed.','Unknown Advanced JSON fields and original source text remain unchanged.']
  };
 }catch(error){return {status:'unavailable',error:error.message,effectiveFields:[],datasets:{},limitations:[]};}
}
