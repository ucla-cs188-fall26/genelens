import {tools} from './examples.js';
import {researchProjects} from './research-examples.js';
import {workspaceSettingsLeaves} from './workspace-settings-destinations.js';
import {workspaceCommandSurface} from './workspace-command-surfaces.js';
import {PROFILE_SETTINGS_HANDLER,parseProfileSettingsId,resolveProfileSetting,searchProfileSettings} from './profile-settings.js';
import {OVERLAY_SETTINGS_HANDLER,parseOverlaySettingsId,resolveOverlaySetting,searchOverlaySettings} from './overlay-settings.js';
import {EVIDENCE_SCALE_SETTINGS_HANDLER,parseEvidenceScaleSettingsId,resolveEvidenceScaleSetting,searchEvidenceScaleSettings} from './evidence-scale-settings.js';
const rows=[
 ['workspace.menu','Workspace menu','View','menu all commands'],
 ['settings.open','Find a setting','View','settings preferences exact controls'],
 ['view.evidence-controls','3D evidence layer controls','View','legend evidence layers page pin'],
 ['workspace.new','New DNA workspace','File','new create molecule'],
 ['workspace.rename','Rename workspace','File','name title workspace metadata','edit'],
 ['workspace.open','Open workspace controls','File','open switch sources collection'],
 ['workspace.import','Import sequence, tracks or project','File','import fasta bed gff vcf archive'],
 ['workspace.copy','Create my copy','File','duplicate editable copy'],
 ['export.open','Export…','File','download artifact sequence evidence run recovery scope'],
 ['export.workspace','Export workspace','File','archive reproducibility'],
 ['export.fasta','Export DNA FASTA','File','saved sequence download'],
 ['export.annotations','Export interval annotations (mapped BED)','File','bed intervals source'],
 ['export.vcf','Export compatible difference (VCF)','File','variants saved difference'],
 ['edit.dna','Edit DNA directly','Edit','sequence bases replace insert delete','edit'],
 ['edit.undo','Undo my last change','Edit','undo transaction','edit'],
 ['edit.redo','Redo my change','Edit','redo transaction','edit'],
 ['recovery.open','Recovery & conflicts','Edit','recovery pending originals failed saves review edit conflicts preserved proposals original requests outcome unknown sketch highlight motif operation operations'],
 ['edit.advanced','Advanced range editor','Edit','bulk exact sequence range'],
 ['history.open','History & replay','Edit','versions compare restore open history timeline'],
 ['layout.studio','Switch to Studio','View','layout workbench'],
 ['layout.immersive','Switch to Immersive','View','layout minimal genome'],
 ['commands.open','Command palette','View','search commands menu'],
 ['view.search','Search genome','View','find gene chromosome location'],
 ['layout.arrange','Arrange this layout','View','settings width size reorder'],
 ['view.tool.orbit','Orbit molecule','View','interaction orbit stop annotation mode'],
 ['view.tool.select','Select DNA in 3D','Annotate','select dna 3d working interval'],
 ['view.frame','Frame opened DNA','View','fit frame zoom locus'],
 ['view.head-on','Reset to head-on view','View','camera rotation reset'],
 ['view.properties','Properties panel','View','inspector inspect selection toggle properties'],
 ['view.dock','Open conventional sequence browser','View','dock 2d sequence bases base pairs'],
 ['view.dock.toggle','Toggle sequence dock','View','toggle dock 2d sequence bases'],
 ['view.collection','Scene collection','View','workspace sources layers controls'],
 ['view.reverse','Reverse-complement display','View','strand orientation'],
 ['view.theme','Toggle theme','View','dark light appearance'],
 ['view.motion','Toggle reduced motion','View','animation accessibility'],
 ['view.conventional','Conventional preset','View','presentation dock tracks'],
 ['layout.reset-immersive','Reset this Immersive arrangement','View','reset local layout'],
 ['view.features','Accessible feature list','View','features in view evidence records'],
 ['view.scene-controls','Scene controls','View','navigation scale rotation tracks metadata'],
 ['workspace.status','Workspace save and synchronization status','View','status save sync offline pending retry recovery'],
 ['tracks.open','Evidence source catalog','View','tracks ucsc hub source schema'],
 ['collaboration.follow','Follow collaborator','View','peer following camera'],
 ['automatic.open','Automatic local context','Tools','motifs orf transcripts guides primers'],
 ['design.open','Design / analysis','Tools','optimization scientific tools'],
 ['models.open','Models','Tools','pretrained train generate training inverse design lab'],
 ['protein.open','Protein tools','Tools','alphafold blast structures'],
 ['research.open','Research prototypes','Tools','simulation experiments'],
 ['annotate.select','Base-snapped range','Annotate','select temporary bases'],
 ['annotate.pin','Pin between bases','Annotate','boundary note','edit'],
 ['annotate.highlight','Highlight interval','Annotate','save annotation bases','edit'],
 ['annotate.highlight.clicks','Highlight by two clicks','Annotate','click start end endpoints highlight annotation prepare','edit'],
 ['annotate.text','Anchored text','Annotate','note DNA','edit'],
 ['annotate.draw','Locus sketch','Annotate','draw on DNA freeform free-form annotation','edit'],
 ['annotate.view-sketch','View sketch (camera attached)','Annotate','draw on this view','edit'],
 ['annotations.open','Manage annotations','Annotate','search notes saved records'],
 ['help.tutorial','Personalized tutorial','Help','learn goals beginner guide'],
 ['help.hints','Navigation and editing hints','Help','shortcuts controls help'],
 ['account.open','Account','Account','sign in out switch guest'],
 ['share.open','Share workspace','Account','invite permissions viewer editor'],
 ['activity.open','Activity','Tools','jobs running completed monitoring recovery'],
 ['models.pretrained','Use pretrained model','Tools','chat no training'],
 ['models.train','Train model','Tools','supervised fine tuning dataset'],
 ['models.generate','Generate candidate','Tools','inverse design unapplied sequence'],
 ['protein.existing','Existing structure','Tools','uniprot coordinates retrieval'],
 ['protein.similarity','Protein similarity search','Tools','blast alignment'],
 ['protein.predict','New structure prediction','Tools','af3 alphafold provider'],
];
const settings=[['history','Recorded History filters','recorded history action family actor filters'],['navigation','Scene navigation settings','scale rotation camera metadata 2d tracks'],['layers','Evidence layers','enabled visible aggregated pinned'],['motifs','Motif settings','collection threshold background jaspar'],['orfs','ORF settings','genetic code frames strands'],['guides','Guide settings','pam nuclease target'],['primers','Primer settings','template length'],['transcript','Transcript preference','isoform source genetic code'],['status','Workspace save status settings','sync retry recovery pending saves'],['appearance','Appearance settings','theme motion'],['layout','Layout settings','width dock arrangement']];
function descriptor([id,label,category,keywords,permission=null]){
 return Object.freeze({id,label,category,path:`${category} > ${label}`,keywords:Object.freeze(keywords.split(' ')),permission,scope:permission==='edit'?'Current working construct':'Current workspace / local presentation',sideEffect:'delegated-existing-command',destination:id,focusTarget:null,shortcut:id==='commands.open'?'Mod+K':null,surface:workspaceCommandSurface(id)});
}
export const workspaceCommands=Object.freeze([...rows.map(descriptor),...tools.map(([id,label])=>descriptor([`design.${id}`,label,'Tools',`design optimize ${id}`])),...researchProjects.map(([id,label])=>descriptor([`research.${id}`,label,'Tools',`research simulation ${id}`])),...settings.map(([id,label,keywords])=>descriptor([`settings.${id}`,label,'Settings',keywords])),...workspaceSettingsLeaves.map(leaf=>Object.freeze({...leaf,path:`Settings > ${leaf.label}`,shortcut:null,surface:workspaceCommandSurface(leaf.id)}))]);
const byId=new Map(workspaceCommands.map(command=>[command.id,command]));
export function resolveWorkspaceCommand(id,context={},handlers={}){
 const command=byId.get(id)||resolveProfileSetting(id,context.profileSettingsCatalog,byId.get('settings.jaspar.query'))||resolveOverlaySetting(id,context.overlaySettingsCatalog,byId.get('settings.layers'))||resolveEvidenceScaleSetting(id,context.evidenceScaleSettingsCatalog,byId.get('settings.layers'));return command?formatCurrentCommand(command,context,handlers):null;
}
// Context preparation is deliberately not the Highlight interval mutation or
// an unconnected palette destination. Dispatch remains the original callback.
const annotationPreparation=Object.freeze({...descriptor(['context.annotate.prepare','Prepare highlight annotation','Annotate','highlight annotation name preparation','edit']),sideEffect:'local-preparation'});
const contextActions=Object.freeze({frame:'view.frame',select:'annotate.select',edit:'edit.advanced',properties:'view.properties',search:'view.search',highlightClicks:'annotate.highlight.clicks'});
export function resolveWorkspaceContextAction(key,{context={},handlers={},onAnnotationPrepare}={}){
 if(key==='annotate')return formatCurrentCommand(annotationPreparation,context,{[annotationPreparation.id]:onAnnotationPrepare});
 return Object.hasOwn(contextActions,key)?resolveWorkspaceCommand(contextActions[key],context,handlers):null;
}
// Private synchronous presentation only. Callers supply either fixed registry
// rows or rows just admitted by current guarded helpers in this same search.
// Dispatch/readCommand still enter through full resolveWorkspaceCommand above.
function formatCurrentCommand(command,context,handlers){
 const id=command.id,declared=context.commandState?.[id],rowUnavailable=parseProfileSettingsId(id)&&context.profileSettingsCatalog?.rowTargetsReady!==true;
 const transientEditReason=!context.readOnly&&!context.replaying&&typeof context.editUnavailableReason==='string'&&context.editUnavailableReason.trim()?context.editUnavailableReason:null;
 const reason=command.dynamicUnavailableReason|| (rowUnavailable?'The exact verified profile checkbox destination is not connected in this presentation yet.':command.permission==='edit'&&(context.canEdit!==true||context.readOnly||context.replaying)?transientEditReason||'Editing authority is unavailable or this construct is read-only. Return to live editing or create an editable copy.':declared?.enabled===false?(declared.reason||'This command is unavailable in the current context.'):typeof commandHandler(command,handlers)!=='function'?'This destination is not connected in this presentation yet.':null);
 return {...command,enabled:reason===null,disabledReason:reason,checked:declared?.checked??command.checked??null};
}
export function searchWorkspaceCommands(query='',context={},handlers={}){
 const words=String(query).slice(0,256).toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
 const fixed=workspaceCommands.filter(command=>{const haystack=[command.label,command.path,...command.keywords].join(' ').toLocaleLowerCase();return words.every(word=>haystack.includes(word));}),profiles=searchProfileSettings(query,context.profileSettingsCatalog,byId.get('settings.jaspar.query'));
 const overlays=searchOverlaySettings(query,context.overlaySettingsCatalog,byId.get('settings.layers'));
 const scales=searchEvidenceScaleSettings(query,context.evidenceScaleSettingsCatalog,byId.get('settings.layers'));
 const results=[...fixed,...profiles.rows,...overlays.rows,...scales.rows].map(command=>formatCurrentCommand(command,context,handlers));Object.defineProperty(results,'profileSummary',{value:Object.freeze({matching:profiles.matching,shown:profiles.shown})});Object.defineProperty(results,'overlaySummary',{value:Object.freeze({matching:overlays.matching,shown:overlays.shown})});Object.defineProperty(results,'scaleSummary',{value:Object.freeze({matching:scales.matching,shown:scales.shown})});return results;
}
function commandHandler(command,handlers){return handlers[command.id]||(parseProfileSettingsId(command.id)?handlers[PROFILE_SETTINGS_HANDLER]:parseOverlaySettingsId(command.id)?handlers[OVERLAY_SETTINGS_HANDLER]:parseEvidenceScaleSettingsId(command.id)?handlers[EVIDENCE_SCALE_SETTINGS_HANDLER]:undefined);}
// Readers MUST expose committed state. UI captures an opaque owner, not a
// workspace string; returning to the same account/workspace must mint a token.
export function dispatchWorkspaceCommand(id,{readContext,readHandlers,expectedOwner,args=[]}={}){
 const context=readContext?.()||{},handlers=readHandlers?.()||{};
 if(expectedOwner!==undefined&&context.ownerToken!==expectedOwner)return {executed:false,reason:'The command belongs to a retired workspace or account.'};
 const command=resolveWorkspaceCommand(id,context,handlers);if(!command?.enabled)return {executed:false,reason:command?.disabledReason||'Unknown workspace command.'};
 return {executed:true,value:commandHandler(command,handlers)({command,context,args})};
}
