import {resolveWorkspaceCommand} from '../../shared/workspace-command-registry.js';
import {EVIDENCE_SCALE_SETTINGS_HANDLER,prepareEvidenceScaleSettings,prepareEvidenceSharedScaleSettings,currentEvidenceScaleTarget} from '../../shared/evidence-scale-settings.js';

// Expected fixture presentation through the actual descriptor API. These local
// nonces are NOT browser authority; native assertions still bind original source
// IDs, controls, payloads and immutable state. Never chooses a fuzzy first match.
export function expectedEvidenceScaleCommandLabel({workspaceId,tracks,track,control,shared=false,units}){
 const selected=shared?(track??null):track,catalog={workspaceId,tracks,readOnly:false,isCurrent:()=>true},rows=shared?prepareEvidenceSharedScaleSettings(catalog):prepareEvidenceScaleSettings(catalog),matches=rows.filter(row=>row.control===control&&(shared?(row.track===selected&&row.group.units===(units??track?.units)):(row.track===selected)));
 if(matches.length!==1)throw Error('Fixture must identify exactly one original source/control');
 const target=currentEvidenceScaleTarget(matches[0].id,catalog);if(!target||target.control!==control||target.track!==selected)throw Error('Fixture source target is not current and exact');
 const command=resolveWorkspaceCommand(matches[0].id,{evidenceScaleSettingsCatalog:catalog},{[EVIDENCE_SCALE_SETTINGS_HANDLER]:()=>{throw Error('Label derivation must not execute');}});
 if(!command?.enabled||!command.sourcePresentation)throw Error('Fixture command presentation is unavailable');return command.label;
}
