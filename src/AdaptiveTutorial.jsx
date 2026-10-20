import React,{useRef,useState} from 'react';
import {TUTORIAL_GOALS,TUTORIAL_LEVELS,normalizeTutorialProfile,tutorialSetup,tutorialSteps,readTutorialProfile,saveTutorialProfile} from '../shared/adaptive-tutorial.js';

// Embed in the application's existing keyboard-accessible dialog shell, or as a
// normal section. This component does not autofocus or issue document commands.
// onApply receives ONLY tutorialSetup's local presentation contract. Root owns
// gesture/composition barriers and must not route the contract through action().
export default function AdaptiveTutorial({userId,storage,initialProfile,onApply,onClose,currentLayout='immersive'}) {
  const [restored]=useState(()=>initialProfile?{profile:initialProfile,error:null}:readTutorialProfile(storage,userId));
  const [profile,setProfile]=useState(()=>normalizeTutorialProfile(restored.profile||{}));
  const [phase,setPhase]=useState('configure'),[step,setStep]=useState(0),[error,setError]=useState(restored.error||''),[pending,setPending]=useState(false);
  const inFlight=useRef(false);
  const steps=tutorialSteps(profile),setup=tutorialSetup(profile),currentStep=steps[step];
  function change(patch){setProfile(previous=>normalizeTutorialProfile({...previous,...patch}));setPhase('configure');setStep(0);}
  function remember(status){const result=saveTutorialProfile(storage,userId,{...profile,status});setError(result.error||'');return result;}
  async function apply(){
    if(inFlight.current)return;
    inFlight.current=true;setPending(true);setError('');
    try {if(typeof onApply!=='function')throw new Error('Tutorial setup is unavailable. You can still read the steps.');await onApply(setup);remember('started');setStep(0);setPhase('guide');}
    catch(failure){setError(failure.message||String(failure));}
    finally{inFlight.current=false;setPending(false);}
  }
  return <section aria-label="Personalized BioLens tutorial" aria-busy={pending}>
    <h2>Make BioLens fit your task</h2>
    <p>Choose your experience and goals for a guided starting arrangement. You can change these choices and replay the tutorial. All tools remain available.</p>
    {error&&<p role="alert">{error}</p>}
    {phase==='configure'&&<>
      <fieldset disabled={pending}><legend>Your experience</legend>{TUTORIAL_LEVELS.map(level=><label key={level}><input type="radio" name="tutorial-level" checked={profile.level===level} onChange={()=>change({level})}/>{level[0].toUpperCase()+level.slice(1)}</label>)}</fieldset>
      <fieldset disabled={pending}><legend>What are you trying to accomplish?</legend>{TUTORIAL_GOALS.map(goal=><label key={goal.id}><input type="checkbox" checked={profile.goals.includes(goal.id)} onChange={event=>change({goals:event.target.checked?[...profile.goals,goal.id]:profile.goals.filter(id=>id!==goal.id)})}/>{goal.label}</label>)}</fieldset>
      <label>Workspace layout <select disabled={pending} value={profile.layout} onChange={event=>change({layout:event.target.value})}><option value="keep">Keep current layout ({currentLayout==='studio'?'Studio':'Immersive'})</option><option value="studio">Studio</option><option value="immersive">Immersive</option></select></label>
      <p>Apply setup and start guide, Read guide without applying setup, or Skip tutorial saves your choices for your account on this device when browser storage is available. Choice edits and Reset tutorial choices are temporary until one of those actions; closing alone does not save them.</p>
      <button disabled={pending||!profile.goals.length} onClick={()=>setPhase('preview')}>Preview setup</button>
    </>}
    {phase==='preview'&&<>
      <h3>Review your starting arrangement</h3>
      <ul><li>{setup.layout?`Switch to ${setup.layout==='studio'?'Studio':'Immersive'}`:'Keep current layout'}.</li><li>Keep the 3D genome browser central.</li><li>Sequence dock: {setup.dockOpen?'open':'closed'}; workspace controls: {setup.menuOpen?'open':'closed'}; automatic context panel: {setup.automationOpen?'open':'closed'}.</li><li>Navigation hints: {setup.hintOpen?'shown':'hidden'}.</li></ul>
      <p>Setup changes local presentation only. Scientific layers and parameters stay under your control. The guide explains the explicit steps for importing, editing, placing annotations and starting analyses.</p>
      <p>{steps.length} guided steps for {profile.level} experience.</p>
      <button disabled={pending} onClick={()=>setPhase('configure')}>Change choices</button>
      <button disabled={pending} onClick={apply}>{pending?'Applying setup…':'Apply setup and start guide'}</button>
      <button disabled={pending} onClick={()=>{remember('started');setStep(0);setPhase('guide');}}>Read guide without applying setup</button>
    </>}
    {phase==='guide'&&<>
      <div role="status" aria-live="polite"><p>Step {step+1} of {steps.length}</p><h3>{currentStep?.title}</h3><p>{currentStep?.guidance?.lead??currentStep?.body}</p></div>
      {currentStep?.guidance&&<details key={`${profile.level}:${currentStep.id}`} open={currentStep.guidance.detailsOpen}><summary>Detailed explanation and safeguards (optional)</summary><p>{currentStep.body}</p></details>}
      <p>You perform each task in the workspace. Advancing this guide marks reading progress only.</p>
      <button disabled={pending||step===0} onClick={()=>setStep(value=>Math.max(0,value-1))}>Previous step</button>
      {step<steps.length-1?<button onClick={()=>setStep(value=>value+1)}>Next step</button>:<button onClick={()=>{remember('completed');setPhase('complete');}}>Finish guide</button>}
    </>}
    {phase==='complete'&&<p role="status">Guide finished. Reopen the tutorial from Help whenever you want to try another workflow.</p>}
    {(phase==='guide'||phase==='complete')&&<button onClick={()=>{setStep(0);setPhase('guide');}}>Replay guide</button>}
    <button disabled={pending} onClick={()=>{setProfile(normalizeTutorialProfile({}));setStep(0);setPhase('configure');}}>Reset tutorial choices</button>
    <button disabled={pending} onClick={()=>{remember('skipped');onClose?.();}}>Skip tutorial</button>
    {onClose&&<button disabled={pending} onClick={onClose}>Close tutorial</button>}
  </section>;
}
