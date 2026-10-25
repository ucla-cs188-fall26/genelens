import {projectionWorkControl} from './projection-work.js';
import {verifiedProteinIdentity} from './protein-context.js';

const limit=()=>Object.assign(new Error('Transcript catalogue logical allocation exceeds capacity.'),{name:'ResourceLimitError'});
function integer(value){if(!Number.isSafeInteger(value)||value<0)throw limit();return value;}
function sum(...terms){let total=0;for(const [factor,count]of terms){integer(count);const value=factor*count;if(!Number.isSafeInteger(value)||!Number.isSafeInteger(total+value))throw limit();total+=value;}return total;}
export function estimateTranscriptCatalogue({models:M,exons:T,listEntries:L,properties:K,stringUnits:S,sources:P}){
 const retainedRows=sum([8,M],[2,T],[4,P],[1,8]),scratchRows=sum([4,M],[4,L],[2,K],[4,P],[1,16]);
 const retainedBytes=sum([1024,M],[96,T],[128,P],[2,S],[1,1024]);
 const reservation=Object.freeze({readers:0,transientBytes:sum([2048,M],[192,L],[32,K],[8,S],[256,P],[1,2048]),retainedBytes,rowSlots:sum([1,retainedRows],[1,scratchRows]),keySlots:sum([1,K],[4,M],[8,P],[1,16])});
 return Object.freeze({reservation,retainedCost:Object.freeze({readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0})});
}
const existing=feature=>feature?.structuralAnnotation?.format==='bigGenePred'?{found:true,model:feature.structuralAnnotation.model}:feature?.details?.transcriptModel?.schema==='biolens-transcript-model/1'?{found:true,model:feature.details.transcriptModel}:feature?.schema==='biolens-transcript-model/1'?{found:true,model:feature}:{found:false};
function inputText(value){
 if(value==null)return '';
 if(['string','number','boolean'].includes(typeof value))return String(value);
 // No unbounded user-defined coercion is executed during scalar preflight.
 throw Object.assign(new Error('This exon-list coercion cannot be prepared within an owned bound.'),{name:'ResourceLimitError'});
}
function* countList(value,work){
 if(Array.isArray(value))return {length:value.length,entries:0,units:0};
 const text=inputText(value);let length=0,start=0;
 for(let index=0;index<text.length;index++){
  const receipt=work.step('catalogue-list-count');if(receipt){yield receipt;work.check();}
  if(text[index]===','){if(index>start)length++;start=index+1;}
 }
 if(start<text.length)length++;
 return {length,entries:length,units:text.length};
}
const field=(feature,key)=>feature?.details!=null&&Object.hasOwn(Object(feature.details),key)?feature.details[key]:feature?.[key];
export function* countTranscriptCatalogueWork(features,options={}){
 const work=projectionWorkControl(options),counts={models:features.length,exons:0,listEntries:0,properties:0,stringUnits:0,sources:1};
 for(let index=0;index<features.length;index++){
  const receipt=work.step('catalogue-row-count');if(receipt){yield receipt;work.check();}
  if(!(index in features))continue;
  const feature=features[index];
  if(existing(feature).found)continue;
  if(!Object.hasOwn(feature||{},'exonStarts')&&!Object.hasOwn(feature?.details||{},'exonStarts'))continue;
  for(const key of ['cdsStart','cdsEnd','transl_table']){
   const value=field(feature,key);
   if(value!==null&&!['undefined','boolean','number','string'].includes(typeof value))throw Object.assign(new Error('This numeric field coercion cannot be prepared within an owned bound.'),{name:'ResourceLimitError'});
   if(typeof value==='string')counts.stringUnits=integer(counts.stringUnits+value.length);
  }
  for(const object of [feature,feature?.details])if(object!=null)for(const key in Object(object))if(Object.hasOwn(Object(object),key)){
   const receipt=work.step('catalogue-property-count');if(receipt){yield receipt;work.check();}
   counts.properties=integer(counts.properties+1);
  }
  const starts=yield* countList(field(feature,'exonStarts'),work),ends=yield* countList(field(feature,'exonEnds'),work);
  counts.exons=integer(counts.exons+starts.length);
  counts.listEntries=integer(counts.listEntries+starts.entries+ends.entries);
  counts.stringUnits=integer(counts.stringUnits+starts.units+ends.units+800);
  for(let candidate=0;candidate<4;candidate++){
   const value=candidate===0?feature?.proteinIdentity:candidate===1?feature:candidate===2?feature?.details?.proteinIdentity:feature?.details;
   if(typeof value?.accession==='string')counts.stringUnits=integer(counts.stringUnits+value.accession.length);
  }
 }
 work.check();return Object.freeze(counts);
}
function* listWork(value,work){
 if(Array.isArray(value))return value;
 const text=String(value??'');let start=0;const tokens=[];
 for(let index=0;index<text.length;index++){
  const receipt=work.step('catalogue-list-parse');if(receipt){yield receipt;work.check();}
  if(text[index]===','){if(index>start)tokens.push(text.slice(start,index));start=index+1;}
 }
 if(start<text.length)tokens.push(text.slice(start));
 const numbers=[];
 for(const token of tokens){const receipt=work.step('catalogue-list-number');if(receipt){yield receipt;work.check();}numbers.push(Number(token));}
 return numbers;
}
export function* transcriptModelWork(feature,options={}){
 const work=options.catalogueControl??projectionWorkControl(options);work.check();
 const prior=existing(feature);if(prior.found)return prior.model;
 if(!Object.hasOwn(feature||{},'exonStarts')&&!Object.hasOwn(feature?.details||{},'exonStarts'))return null;
 const raw={};
 for(const object of [feature,feature?.details])if(object!=null)for(const key of Reflect.ownKeys(Object(object))){
  const receipt=work.step('catalogue-property-copy');if(receipt){yield receipt;work.check();}
  if(Object.getOwnPropertyDescriptor(Object(object),key)?.enumerable)Object.defineProperty(raw,key,{value:object[key],enumerable:true,writable:true,configurable:true});
 }
 const starts=yield* listWork(raw.exonStarts,work),ends=yield* listWork(raw.exonEnds,work);
 if(!starts.length||starts.length!==ends.length||!Number.isFinite(Number(raw.cdsStart))||!Number.isFinite(Number(raw.cdsEnd)))return null;
 const exons=new Array(starts.length);
 for(let index=0;index<starts.length;index++){
  const receipt=work.step('catalogue-exon-build');if(receipt){yield receipt;work.check();}
  if(index in starts)exons[index]=Object.freeze({start:starts[index],end:ends[index]});
 }
 Object.freeze(exons);
 work.check();return Object.freeze({id:raw.name||feature.name,version:raw.version||raw.name||'not supplied',chrom:raw.chrom,genome:raw.genome||raw.assembly,strand:raw.strand||feature.strand,cdsStart:Number(raw.cdsStart),cdsEnd:Number(raw.cdsEnd),exons,partial:raw.cdsStartStat&&raw.cdsStartStat!=='cmpl'||raw.cdsEndStat&&raw.cdsEndStat!=='cmpl',geneticCode:Number(raw.transl_table||1),format:'genePred',phasePolicy:'Complete genePred CDS begins at first coding base; partial CDS is unresolved',...verifiedProteinIdentity(feature)});
}
export function* parseTranscriptCatalogueWork(features,options={}){
 const work=projectionWorkControl(options),models=[],nested={...options,catalogueControl:work};
 for(let index=0;index<features.length;index++){
  const receipt=work.step('catalogue-model');if(receipt){yield receipt;work.check();}
  if(index in features){const model=yield* transcriptModelWork(features[index],nested);if(model)models.push(model);}
 }
 work.check();return Object.freeze(models);
}
