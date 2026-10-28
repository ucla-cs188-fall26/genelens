import {navigationWheelHint} from './navigation-wheel.js';
import {framingGestureLabel} from './platform-shortcuts.js';

// Presentation destinations only. These IDs open the original guarded controls;
// this list cannot submit, change a scientific parameter, or apply an example.
const tasks=Object.freeze({
 orientation:['view.scene-controls'],
 explore:['view.search','tracks.open','view.features'],
 annotate:['annotate.select','annotations.open','recovery.open'],
 edit:['edit.advanced','settings.transcript','settings.motifs','history.open'],
 variants:['workspace.import','design.ancestry-classifier','design.ancestry'],
 design:['settings.guides','settings.primers','design.open'],
 proteins:['settings.transcript','protein.existing','protein.similarity','protein.predict'],
 research:['research.open'],
 pretrained:['models.pretrained'],
 continuity:['history.open','workspace.status'],
});
const allowed=new Set(Object.values(tasks).flat());
export const isTutorialTaskCommand=id=>allowed.has(id);
export function tutorialTaskCommands(step){return tasks[step?.goal||step?.id]||[];}
export function tutorialSearchMatches(query,...values){const words=String(query??'').toLowerCase().trim().split(/\s+/).filter(Boolean),haystack=values.join(' ').toLowerCase();return words.every(word=>haystack.includes(word));}
export function tutorialNavigationText(text,preferences,platform){return String(text??'').replace('Scroll to zoom.',`${navigationWheelHint(preferences)}.`).replace('hold Ctrl while choosing a record',`use ${framingGestureLabel(platform)} while choosing a record`);}
