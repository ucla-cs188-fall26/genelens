import {readLosslessJSONObject} from './lossless-json-object.js';import {patchLosslessJSONPath,readLosslessJSONPath} from './lossless-json-path.js';import {dna} from './model.js';
const number=(key,label,hint,min=null,max=null,integer=false)=>({key,label,hint,type:'number',min,max,integer});
const text=(key,label,hint,rule=null)=>({key,label,hint,type:'text',rule});const boolean=(key,label,hint)=>({key,label,hint,type:'boolean'});
const scalar={
 codon:[text('protein','Protein objective','Standard genetic code only. Supply the explicit protein; no arbitrary genomic DNA is translated by this form.','protein'),number('gcMin','Minimum codon GC fraction','Existing solver default: 0.',0,1),number('gcMax','Maximum codon GC fraction','Existing solver default: 1.',0,1)],
 assembly:[number('minOverlap','Minimum read overlap','Existing solver default: 1 bp.',0,null,true),boolean('requireOverlap','Require the minimum overlap on every join','Omitted or false permits joins without the requested overlap.')],
 haplotype:[number('loci','Number of phased loci','Required: 1–300; omitted input is not inferred from working DNA.',1,300,true),number('ploidy','Ploidy','Existing solver default: 2; supported 2–4.',2,4,true)],
 breeding:[text('target','Target haplotype','Supply 1–20 explicit biallelic loci; no target is inferred.','haplotype'),number('generations','Maximum generations','Existing solver default: 3.',1,5,true),number('maxCrosses','Maximum crosses','Omitted solver limit: Number.MAX_SAFE_INTEGER.',0,null,true),number('beamWidth','Beam search width','Existing solver default: 12.',2,30,true),number('draws','Sampled offspring per cross','Existing solver default: 128.',1,1024,true),number('seed','Simulation seed','Existing solver default: 42; original generator semantics unchanged.'),number('generationWeight','Generation objective weight','Existing solver default: 1.'),number('crossWeight','Cross objective weight','Existing solver default: 1.'),number('offspringWeight','Offspring objective weight','Existing solver default: 0.01.'),number('probabilityWeight','Probability objective weight','Existing solver default: 1.')],
 knockout:[],metabolic:[text('product','Product reaction ID','Choose an existing reaction identity. Other supplied reaction objectives remain unchanged.','product')]
};
const collection={
 codon:[],assembly:[{key:'reads',label:'Oriented assembly reads',fields:[text('$value','Read sequence','Explicit supplied read; orientation and errors are not inferred.','dna')]}],
 haplotype:[{key:'reads',label:'Observed phased reads',fields:[text('$value','Observed read alleles','Use 0/1/- for every declared locus; missing alleles stay missing.','phasedRead')]}],
 breeding:[{key:'parents',label:'Diploid parents',fields:[text('firstHaplotype','First phased haplotype','Explicit first parental haplotype.','haplotype'),text('secondHaplotype','Second phased haplotype','Explicit second parental haplotype.','haplotype')]},{key:'recombination',label:'Adjacent-locus recombination',fields:[number('$value','Recombination probability','One value per adjacent locus pair; omitted array uses 0.5.',0,0.5)]}],
 knockout:[{key:'genes',label:'Knockout costs',fields:[number('cost','Gene knockout cost','Existing default: 1; updating a string gene makes its cost explicit.')]},{key:'pathways',label:'Required pathway states',fields:[{key:'logic',label:'Pathway gene logic',type:'choice',options:['AND','OR'],hint:'AND requires all genes; OR means redundant genes.'},boolean('active','Require pathway active','Explicit true keeps the pathway active; false requires inactivation.')]}],
 metabolic:[{key:'reactions',label:'Reaction bounds and objectives',fields:[number('lower','Minimum reaction flux','Existing solver default: 0; reversible flux may be negative.'),number('upper','Maximum reaction flux','Existing solver default: 1000.'),number('objective','Reaction objective coefficient','Existing default: 0; the product reaction always has coefficient 1.')]}]
};
function parseValue(field,draft,model){
 if(field.type==='boolean'){if(typeof draft!=='boolean')throw Error('Choose an explicit boolean value.');return draft;}
 if(field.type==='choice'){if(!field.options.includes(draft))throw Error('Choose a supported explicit value.');return draft;}
 if(field.type==='number'){
  if(typeof draft!=='string'||! /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(draft.trim()))throw Error('Finish a numeric draft before updating input.');const value=Number(draft);if(!Number.isFinite(value))throw Error('Enter a finite number.');if(field.integer&&!Number.isSafeInteger(value))throw Error('Enter a safe whole number.');if(field.min!==null&&value<field.min||field.max!==null&&value>field.max)throw Error('Value is outside the existing supported range.');return value;
 }
 if(typeof draft!=='string'||!draft.length)throw Error('Enter an explicit nonempty value.');
 if(field.rule==='protein'&&! /^[ACDEFGHIKLMNPQRSTVWY*]{1,200}$/.test(draft))throw Error('Supply 1–200 standard amino-acid symbols in uppercase.');
 if(field.rule==='haplotype'&&! /^[01]{1,20}$/.test(draft))throw Error('Use 1–20 biallelic loci (0/1).');
 if(field.rule==='dna')dna(draft);
 if(field.rule==='phasedRead'&&(! /^[01-]+$/.test(draft)||!Number.isSafeInteger(model.loci)||draft.length!==model.loci))throw Error('The read must use 0/1/- at every explicitly declared locus.');
 if(field.rule==='product'&&(!Array.isArray(model.reactions)||model.reactions.filter(row=>row?.id===draft).length!==1))throw Error('Choose one unique existing product reaction ID.');
 return draft;
}
export function readOptimizerInputFields(input,kind){
 try{if(!Object.hasOwn(scalar,kind))throw Error('Structured preparation is unavailable for this mode.');const {model}=readLosslessJSONObject(input);return {ok:true,fields:scalar[kind].map(field=>({...field,provided:Object.hasOwn(model,field.key),value:model[field.key]})),collections:collection[kind].map(group=>({...group,rows:Array.isArray(model[group.key])?model[group.key]:null}))};}catch(error){return {ok:false,error:error.message,fields:[],collections:[]};}
}
export function patchOptimizerInputField(input,kind,key,draft,{index=null,field=null}={}){
 try{
  if(!Object.hasOwn(scalar,kind))throw Error('Choose a registered preparation mode.');const {model}=readLosslessJSONObject(input);let definition,path;
  if(index===null){definition=scalar[kind].find(value=>value.key===key);path=[key];}
  else{
   const group=collection[kind].find(value=>value.key===key);definition=group?.fields.find(value=>value.key===field);const rows=model[key];if(!group||!Array.isArray(rows)||!Number.isSafeInteger(index)||index<0||index>=rows.length)throw Error('Choose an exact existing dataset occurrence.');const row=rows[index];
   if(['parents','genes','pathways','reactions'].includes(key)){const id=key==='genes'&&typeof row==='string'?row:row?.id;if(typeof id!=='string'||!id||rows.filter(value=>(key==='genes'&&typeof value==='string'?value:value?.id)===id).length!==1)throw Error('The original row needs one unique string identity.');if(typeof row!=='string'&&readLosslessJSONObject(readLosslessJSONPath(input,[key,index])).entries.filter(entry=>entry.key==='id').length!==1)throw Error('Duplicate row identity is ambiguous; repair Advanced JSON first.');}
   path=[key,index,...(field==='$value'?[]:field==='firstHaplotype'?['haplotypes',0]:field==='secondHaplotype'?['haplotypes',1]:[field])];
  }
  if(!definition)throw Error('The selected field is not editable in this mode.');const value=parseValue(definition,draft,model);
  if(kind==='metabolic'&&key==='product'){const selected=model.reactions.findIndex(row=>row?.id===value);if(readLosslessJSONObject(readLosslessJSONPath(input,['reactions',selected])).entries.filter(entry=>entry.key==='id').length!==1)throw Error('Duplicate product reaction identity is ambiguous.');}
  if(key==='reactions'&&field==='objective'&&model.reactions[index].id===model.product)throw Error('The product reaction objective is fixed at 1 by this solver.');
  if(index!==null&&key==='parents'&&value.length!==model.target?.length)throw Error('Parental haplotypes must match the explicit target locus count.');
  let next;if(index!==null&&key==='genes'&&typeof model.genes[index]==='string')next=patchLosslessJSONPath(input,[key,index],{id:model.genes[index],cost:value});else next=patchLosslessJSONPath(input,path,value);
  const parsed=readLosslessJSONObject(next),result=parsed.model;if(kind==='codon'&&['gcMin','gcMax'].includes(key)){if(['gcMin','gcMax'].some(name=>parsed.entries.filter(entry=>entry.key===name).length>1))throw Error('Duplicate GC bound is ambiguous.');if(typeof result.gcMin==='number'&&typeof result.gcMax==='number'&&result.gcMin>result.gcMax)throw Error('Minimum GC must not exceed maximum GC.');}
  if(key==='reactions'&&['lower','upper'].includes(field)){const reaction=result.reactions[index],row=readLosslessJSONObject(readLosslessJSONPath(next,['reactions',index]));if(['lower','upper'].some(name=>row.entries.filter(entry=>entry.key===name).length>1))throw Error('Duplicate flux bound is ambiguous.');if(!Number.isFinite(reaction.lower??0)||!Number.isFinite(reaction.upper??1000))throw Error('Both flux bounds must be finite values.');if((reaction.lower??0)>(reaction.upper??1000))throw Error('Minimum reaction flux must not exceed maximum.');}
  return {ok:true,text:next};
 }catch(error){return {ok:false,text:input,error:error.message};}
}
