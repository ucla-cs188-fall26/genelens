import {automaticAnalysisSourceManifest,automaticAnalysisStateFrame} from '../../shared/automatic-input-state-frame.js';
import {useNavigationLayerProducer} from '../../src/use-navigation-layer-producer.js';
import {automaticLayerPlan} from '../../shared/navigation-layer-producers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import React,{act,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from '@react-three/fiber';
import {bindLocalResult,transcriptModel,runAutomaticAnalysis} from '../../shared/automatic-analysis.js';
import {createLatestOnlyController} from '../../shared/latest-only-controller.js';
import {createPrimitiveExecutionKeyReader} from '../../shared/primitive-execution-key-reader.js';
import {localExecutionDependencies} from '../../shared/local-execution-memo.js';
import {transcriptSelectionKey} from '../../shared/transcript-selection.js';
import {transcriptReferenceIntervals,localReferenceRequestIdentities} from '../../shared/transcript-reference.js';
import {bindSelectionOnlyResult} from '../../shared/selection-only-binding.js';
import {phaseDiagnosticTask,recordWorkerPhase,recordPhasePublication} from '../../shared/phase-diagnostic.js';
import {recordOrdinaryTranscriptInputs,transcriptDiagnosticEnabled} from '../../shared/transcript-dependency-diagnostic.js';
import {createOrdinaryReferenceLeaseOwner} from '../../shared/ordinary-reference-lease-owner.js';

// Actual exported hook, extracted by AST. Only browser Worker delivery and the
// native host renderer are controlled; controller/key/science bindings are real.
const source=await readFile(new URL('../../src/AutomaticAnalysis.jsx',import.meta.url),'utf8');
const declaration=parse(source,{sourceType:'module',plugins:['jsx']}).program.body
 .filter(node=>node.type==='ExportNamedDeclaration'&&node.declaration?.id?.name==='useAutomaticAnalysis');
assert.equal(declaration.length,1);
const bindings={automaticAnalysisSourceManifest,automaticAnalysisStateFrame,useNavigationLayerProducer,automaticLayerPlan,createOrdinaryReferenceLeaseOwner,useEffect,useLayoutEffect,useMemo,useRef,useState,bindLocalResult,transcriptModel,
 createLatestOnlyController,createPrimitiveExecutionKeyReader,localExecutionDependencies,
 transcriptSelectionKey,transcriptReferenceIntervals,localReferenceRequestIdentities,
 bindSelectionOnlyResult,phaseDiagnosticTask,recordWorkerPhase,recordPhasePublication,recordOrdinaryTranscriptInputs,transcriptDiagnosticEnabled,
 EMPTY_MODELS:[],EMPTY_SEGMENTS:[]};
const body=source.slice(declaration[0].declaration.start,declaration[0].declaration.end)
 .replaceAll('import.meta.url',JSON.stringify(new URL('../../src/AutomaticAnalysis.jsx',import.meta.url).href));
export const useActualHook=new Function(...Object.keys(bindings),body+';return useAutomaticAnalysis;')(...Object.values(bindings));
