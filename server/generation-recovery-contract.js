import crypto from 'node:crypto';
import {canonicalInput} from '../shared/analysis-run.js';
export const generationRecoveryHash=value=>crypto.createHash('sha256').update(canonicalInput(value)).digest('hex');
export const generationRawHash=value=>crypto.createHash('sha256').update(value,'utf8').digest('hex');
export const generationTerminal=status=>['completed','failed','cancelled'].includes(status);
export function generationRecoveryLedger(workspace,userId){
 return (workspace.computationRuns||[]).filter(run=>run.userId===userId&&run.action==='generation'&&run.provider==='local-generation').map(run=>({id:run.id,status:run.status,inputHash:run.inputHash,preparationSha256:run.recoveryArchive?.receipt?.preparationSha256??null})).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}
export function publicGenerationWorkspace(workspace){
 const {generationRecoveryQuarantines,...publicWorkspace}=workspace;
 return publicWorkspace;
}
