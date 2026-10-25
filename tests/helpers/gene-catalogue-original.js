import {readFile} from 'node:fs/promises';
import {originalTranscriptPresentation} from './gene-model-original.js';
import {bindSelectedEvidenceRecords} from '../../shared/evidence-selected-source.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../../shared/automatic-scene-gate.js';
const fixture=JSON.parse(await readFile(new URL('../fixtures/gene-catalogue-before-work.json',import.meta.url),'utf8'));
// Literal original useMemo body and bounds/matches, captured by AST before the
// consumer changes. Private binder's legacy body is unchanged, in its real realm.
export const originalGeneCatalogue=new Function('mergeTranscriptDisplayRecords','transcriptSpanSegments','bindSelectedEvidenceRecords','AUTOMATIC_PRESENTATION_GATE',`return function({state,view,data,chromosomeOverview}){${fixture.bounds}const matches=${fixture.matches};return (()=>${fixture.body})();};`)(originalTranscriptPresentation.mergeTranscriptDisplayRecords,originalTranscriptPresentation.transcriptSpanSegments,bindSelectedEvidenceRecords,AUTOMATIC_PRESENTATION_GATE);
