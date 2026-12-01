// Prototype A: plain-language descriptions of the SAME inputs and outputs the
// Models panel already accepts. Nothing here changes what is submitted or
// returned; it only names what the existing fields hold and what is still
// missing before an existing action can run.
// The button labels stay exactly as they were: this prototype tests whether
// clearer surroundings help, not whether renaming the actions helps.
export const MODEL_STEPS=Object.freeze([
  Object.freeze({id:'pretrained',label:'Use pretrained',summary:'Try the model as it comes. Ask it a question; nothing is taught or saved.'}),
  Object.freeze({id:'train',label:'Train',summary:'Teach it your examples: pairs of a description and the DNA that matches it.'}),
  Object.freeze({id:'generate',label:'Generate',summary:'Describe the DNA you want. A model you trained proposes a sequence.'}),
]);

const countLabel=(count,one,many)=>`${count} ${count===1?one:many}`;

/** Describes the training dataset text already in the editor. Never rewrites it. */
export function datasetSummary(configText){
  if(typeof configText!=='string'||!configText.trim())return {status:'empty',headline:'No dataset yet',detail:'Import paired examples or load the built-in example.',pairCount:0,validationCount:0,tasks:[],problems:[]};
  let parsed;
  try{parsed=JSON.parse(configText);}
  catch(error){return {status:'unreadable',headline:'This dataset cannot be read yet',detail:`The text is not valid JSON: ${error.message}`,pairCount:0,validationCount:0,tasks:[],problems:['Fix the highlighted text, or press Reset example to start from a working dataset.']};}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return {status:'unreadable',headline:'This dataset cannot be read yet',detail:'The top level must be an object holding a pairs list.',pairCount:0,validationCount:0,tasks:[],problems:['Press Reset example to start from a working dataset.']};
  const pairs=Array.isArray(parsed.pairs)?parsed.pairs:[],validation=Array.isArray(parsed.validationPairs)?parsed.validationPairs:[];
  const problems=[];
  if(!Array.isArray(parsed.pairs))problems.push('No pairs list found. Training needs a "pairs" list of description and DNA examples.');
  else if(!pairs.length)problems.push('The pairs list is empty. Add at least one description and its DNA.');
  const malformed=pairs.filter(pair=>!pair||typeof pair.function!=='string'||!pair.function.trim()||typeof pair.dna!=='string'||!/^[ACGT]+$/i.test(pair.dna.trim()));
  if(malformed.length)problems.push(`${countLabel(malformed.length,'example needs','examples need')} both a description and DNA written only with A, C, G and T.`);
  if(!validation.length)problems.push('No held-out examples. Without them the reported score only repeats what the model was taught.');
  const tasks=[...new Set(pairs.map(pair=>typeof pair?.function==='string'?pair.function.trim():'').filter(Boolean))];
  const headline=pairs.length?`${countLabel(pairs.length,'teaching example','teaching examples')}, ${countLabel(validation.length,'held-out check','held-out checks')}`:'No teaching examples yet';
  const steps=Number.isFinite(parsed.steps)?parsed.steps:null;
  return {status:problems.length?'incomplete':'ready',headline,
    detail:steps===null?'No step count recorded; the server default applies.':`${countLabel(steps,'training step','training steps')} recorded.`,
    pairCount:pairs.length,validationCount:validation.length,tasks,problems};
}

/** Why the existing Generate button is or is not available, in plain language. */
export function generationChecklist({modelId='',modelChoices=0,functionText='',temperatureReady=true,temperatureNote='',blockedReason=null}={}){
  const items=[
    {id:'model',label:'Pick a model you already trained',
      state:modelChoices===1?'done':'todo',
      detail:modelChoices===1?'One finished training run is selected.':!modelId?'Choose a finished run from the list above.':modelChoices>1?'More than one finished run uses this name. Open the run history and pick one.':'The selected run is no longer listed. Pick a finished run.'},
    {id:'function',label:'Describe the DNA you want',
      state:functionText.trim()?'done':'todo',
      detail:functionText.trim()?'A description is written.':'Write what the DNA should do, in the box below.'},
    {id:'temperature',label:'Settle the temperature value',
      state:temperatureReady?'done':'todo',
      detail:temperatureReady?'Using the committed value.':temperatureNote||'Press Enter to keep the number you typed, or Escape to put the old one back.'},
  ];
  if(blockedReason)items.push({id:'blocked',label:'Wait for the current run',state:'blocked',detail:blockedReason});
  const remaining=items.filter(item=>item.state!=='done');
  return {items,ready:remaining.length===0,
    summary:remaining.length===0?'Everything needed is ready.':remaining.length===1?`One thing left: ${remaining[0].label.toLowerCase()}.`:`${remaining.length} things left before this can run.`};
}
