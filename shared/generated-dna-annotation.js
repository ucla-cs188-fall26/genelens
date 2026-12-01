// Prototype C: describe what is actually in a generated sequence, and whether
// it matches what was asked for. Every statement here is an exact match or a
// translation of the bases returned; none of it is evidence that the sequence
// works, and nothing is reported as present unless it was found.
import {MOTIF_COLLECTIONS} from './automatic-analysis.js';
import {enumerateOrfs} from './local-orfs.js';

const RESTRICTION=MOTIF_COLLECTIONS.find(collection=>collection.id==='restriction-v1');
export const KNOWN_SITES=Object.freeze(RESTRICTION.motifs.map(motif=>Object.freeze({name:motif.id,pattern:motif.pattern})));
export const FEATURE_KINDS=Object.freeze({
  'restriction-site':Object.freeze({label:'Recognition site',lane:0,color:'#66dfb1'}),
  'reading-frame':Object.freeze({label:'Open reading frame',lane:1,color:'#7db4f0'}),
  'unreadable':Object.freeze({label:'Not a DNA base',lane:2,color:'#e8737d'}),
});

const occurrences=(sequence,pattern)=>{
  const at=[];
  for(let index=sequence.indexOf(pattern);index!==-1;index=sequence.indexOf(pattern,index+1))at.push({start:index,end:index+pattern.length});
  return at;
};

function requestedFeatures(requestText){
  const text=typeof requestText==='string'?requestText:'';
  const requested=[];
  for(const site of KNOWN_SITES)
    if(new RegExp(`\\b(?:${site.name}|${site.pattern})\\b`,'i').test(text))
      requested.push({id:`site:${site.name}`,kind:'restriction-site',label:`${site.name} site (${site.pattern})`,pattern:site.pattern});
  const peptide=text.match(/\b(?:peptide|protein)\b[^A-Z]{0,20}([ACDEFGHIKLMNPQRSTVWY]{3,100})\b/i);
  if(peptide)requested.push({id:`peptide:${peptide[1].toUpperCase()}`,kind:'peptide',label:`The peptide ${peptide[1].toUpperCase()}`,protein:peptide[1].toUpperCase()});
  return requested;
}

/** Exact matches and translations for a generated sequence. Pure. */
export function annotateGeneratedDna(sequence,requestText=''){
  if(typeof sequence!=='string'||!sequence.trim())
    return {status:'absent',sequence:'',length:0,gc:null,features:[],requested:requestedFeatures(requestText).map(item=>({...item,satisfied:false,at:[],note:'No sequence was returned, so nothing could be checked.'})),note:'No sequence to show.'};
  const raw=sequence.trim().toUpperCase();
  const features=[];
  for(let index=0;index<raw.length;index++)
    if(!'ACGT'.includes(raw[index])){
      const previous=features.at(-1);
      if(previous?.kind==='unreadable'&&previous.end===index)previous.end=index+1;
      else features.push({id:`unreadable:${index}`,kind:'unreadable',start:index,end:index+1,strand:null,label:'Not a DNA base',detail:'This character is not A, C, G or T, so it is not read as DNA.'});
    }
  const readable=features.every(feature=>feature.kind!=='unreadable');

  for(const site of KNOWN_SITES)
    for(const span of occurrences(raw,site.pattern))
      features.push({id:`site:${site.name}:${span.start}`,kind:'restriction-site',...span,strand:'both',
        label:`${site.name} site`,
        detail:`An exact ${site.pattern} match at bases ${span.start+1}–${span.end}. This sequence is palindromic, so it reads the same on both strands. An exact match is not proof the enzyme cuts here.`});

  let frames={candidates:[]};
  if(readable&&raw.length>=6)
    // Complete frames only: a truncated frame's translation would invite a
    // reading of the sequence that the bases do not support.
    frames=enumerateOrfs(raw,{minLength:6,cap:50,strands:['+','-'],partialPolicy:'complete-only'});
  for(const candidate of frames.candidates||[])
    features.push({id:`orf:${candidate.strand}:${candidate.start}`,kind:'reading-frame',start:candidate.start,end:candidate.end,strand:candidate.strand,
      label:`Reads as ${candidate.protein.replace(/\*$/,'')||'no amino acids'}`,
      detail:`Bases ${candidate.start+1}–${candidate.end} on the ${candidate.strand} strand translate to ${candidate.protein} under the standard genetic code. A translation is not evidence that anything is made from it.`,
      protein:candidate.protein});

  features.sort((first,second)=>first.start-second.start||first.end-second.end||first.id.localeCompare(second.id));

  const bases=raw.split('').filter(base=>'ACGT'.includes(base));
  const gc=bases.length?bases.filter(base=>base==='G'||base==='C').length/bases.length:null;

  const requested=requestedFeatures(requestText).map(item=>{
    if(item.kind==='restriction-site'){
      const at=occurrences(raw,item.pattern);
      return {...item,satisfied:at.length>0,at,
        note:at.length?`Found ${at.length===1?'once':`${at.length} times`}, first at base ${at[0].start+1}.`:'Not found anywhere in the returned sequence.'};
    }
    const matches=(frames.candidates||[]).filter(candidate=>candidate.protein.replace(/\*$/,'')===item.protein);
    return {...item,satisfied:matches.length>0,at:matches.map(candidate=>({start:candidate.start,end:candidate.end})),
      note:matches.length?`A reading frame at base ${matches[0].start+1} translates to exactly this.`:'No complete reading frame translates to exactly this peptide.'};
  });

  return {status:readable?'ready':'partly-unreadable',sequence:raw,length:raw.length,gc,features,requested,
    note:readable?'Exact matches and translations of the bases returned. None of this shows the sequence works.':'Some characters are not DNA bases; reading frames were not translated.'};
}

/** Lane and span geometry for the 3D view. Pure, so it can be tested alone. */
export function annotationLayout(annotation,{width=20}={}){
  const length=Math.max(1,annotation.length);
  const scale=width/length;
  return {width,scale,length,
    spans:annotation.features.map(feature=>{
      const kind=FEATURE_KINDS[feature.kind];
      const extent=Math.max(feature.end-feature.start,1)*scale;
      return {id:feature.id,feature,color:kind.color,lane:kind.lane,
        x:-width/2+(feature.start*scale)+extent/2,
        y:.9+kind.lane*.95,
        extent};
    })};
}
