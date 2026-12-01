// Prototype B: turn a plain-English request into the technical request the
// existing /generate endpoint already takes. It never invents a constraint the
// person did not write, and it always reports what it could not read, so the
// chat can ask instead of guessing.
import {MOTIF_COLLECTIONS} from './automatic-analysis.js';

const RESTRICTION=MOTIF_COLLECTIONS.find(collection=>collection.id==='restriction-v1');
const SITES=Object.freeze(RESTRICTION.motifs.map(motif=>Object.freeze({name:motif.id,pattern:motif.pattern})));
const AMINO_ACIDS='ACDEFGHIKLMNPQRSTVWY';
// Only the one-letter codes, and only in capitals: "starting" is spelled
// entirely from the amino-acid alphabet too. Three-letter names are not read,
// and saying so is better than mapping "Met" onto M and guessing the rest.
const PEPTIDE_WORD=/\b(?:peptides?|proteins?|amino acids?)\b/i;
const ENCODING_VERB=/\b(?:encode|encodes|encoding|express|expresses|translate|translates)\b/i;
const CAPITAL_RUN=new RegExp(`\\b[${AMINO_ACIDS}]{3,100}\\b`,'g');
// Capitalised words that are not peptides. A run of only A, C, G and T is a
// DNA sequence, which is handled separately, so it is excluded as well.
const NOT_PEPTIDE=new Set(['DNA','RNA','PCR','ORF','UTR','CDS','ATP','GTP','GFP','RFP','YFP','TATA','CPG']);
const capitalRuns=text=>[...text.matchAll(CAPITAL_RUN)].map(match=>match[0])
  .filter(run=>!NOT_PEPTIDE.has(run)&&!/^[ACGT]+$/.test(run));

const normalise=text=>text.replace(/\s+/g,' ').trim();

function readSites(text){
  const found=[];
  for(const site of SITES){
    const byName=new RegExp(`\\b${site.name}\\b`,'i').test(text);
    const bySequence=new RegExp(`\\b${site.pattern}\\b`,'i').test(text);
    if(byName||bySequence)found.push({...site,namedBy:byName?'name':'sequence'});
  }
  return found;
}

function readPeptide(text){
  const word=PEPTIDE_WORD.exec(text);
  if(word){
    // Right after "peptide"/"protein", so "DNA … the peptide MALA" reads MALA.
    const [run]=capitalRuns(text.slice(word.index+word[0].length,word.index+word[0].length+24));
    if(run)return run;
  }
  // "Encode MALA" with no such word: read it, and the reply says what it read.
  if(ENCODING_VERB.test(text)){
    const [run]=capitalRuns(text);
    if(run)return run;
  }
  return null;
}

function readLength(text){
  const match=text.match(/\b(?:about|around|roughly|approximately|~)?\s*(\d{1,5})\s*(?:bp|base pairs?|bases|nucleotides?|nt)\b/i);
  if(!match)return null;
  const bases=Number(match[1]);
  return Number.isSafeInteger(bases)&&bases>0?bases:null;
}

function readGc(text){
  const match=text.match(/\b(\d{1,3})\s*%\s*(?:gc|g\/c|gc[- ]content)\b|\bgc(?:[- ]content)?\s*(?:of|at|near|around|about)?\s*(\d{1,3})\s*%/i);
  if(!match)return null;
  const percent=Number(match[1]??match[2]);
  return Number.isFinite(percent)&&percent>=0&&percent<=100?percent:null;
}

/** Reads a plain-English request. Returns the constraints it recognised, the
 * canonical technical description to submit, and what it could not read. */
export function interpretFunctionRequest(text){
  const source=typeof text==='string'?normalise(text):'';
  if(!source)return {source:'',constraints:[],canonicalFunction:'',unread:[],questions:['What should this DNA do? For example: include an EcoRI site, or encode the peptide MALA.'],ready:false};
  const constraints=[],unread=[],questions=[];

  for(const site of readSites(source))constraints.push({kind:'restriction-site',label:`Include the ${site.name} site`,
    detail:`${site.name} recognises ${site.pattern}. You named it by ${site.namedBy}.`,
    canonical:`DNA containing the ${site.name} recognition site ${site.pattern}`});

  const peptide=readPeptide(source);
  if(peptide)constraints.push({kind:'peptide',label:`Encode the peptide ${peptide}`,
    detail:`${peptide.length} amino acids, written in one-letter codes.`,canonical:`Encode the peptide ${peptide}`});
  else if(PEPTIDE_WORD.test(source))
    unread.push({kind:'peptide',note:'A protein was mentioned, but no one-letter sequence was found. Write it like MALA; three-letter names such as Met-Ala are not read.'});

  const length=readLength(source);
  if(length!==null)constraints.push({kind:'length',label:`About ${length} bases long`,
    detail:'Recorded with the request. The model is not held to an exact length.',canonical:`about ${length} bases long`});

  const gc=readGc(source);
  if(gc!==null)constraints.push({kind:'gc',label:`Around ${gc}% GC`,
    detail:'Recorded with the request. It is not enforced or checked afterwards.',canonical:`around ${gc}% GC content`});

  if(/\b(promoter|enhancer|terminator|ribosome binding site|rbs|signal peptide|intron|splice)\b/i.test(source))
    unread.push({kind:'element',note:'Named regulatory elements are not part of what this model was taught. It can still be asked, but the request is passed on as plain text.'});

  if(!constraints.length)questions.push('I could not find a constraint I recognise. Try naming a restriction site (EcoRI, BamHI, HindIII) or a peptide in one-letter codes.');
  for(const item of unread)questions.push(item.note);

  // Known constraints lead, so the submitted text matches the phrasing the
  // model was trained on; anything else is appended verbatim, never dropped.
  const known=constraints.map(constraint=>constraint.canonical);
  const canonicalFunction=known.length?known.join('; '):source;
  return {source,constraints,canonicalFunction,unread,questions,ready:constraints.length>0};
}

/** What the assistant says back: a readable account of the interpretation. */
export function describeInterpretation(interpretation){
  if(!interpretation.source)return 'Tell me what the DNA should do and I will turn it into a request.';
  if(!interpretation.constraints.length)return 'I could not read a constraint from that, so I will send it on as written.';
  const lead=interpretation.constraints.length===1?'I read one requirement:':`I read ${interpretation.constraints.length} requirements:`;
  const listed=interpretation.constraints.map(constraint=>constraint.label.replace(/^./,character=>character.toLowerCase())).join(', ');
  const caveat=interpretation.unread.length?' There is also something I could not read.':'';
  return `${lead} ${listed}.${caveat}`;
}
