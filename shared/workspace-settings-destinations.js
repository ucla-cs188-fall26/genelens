/** Existing controls only. Inventory is not a claim of native focus/parity. */
import {arrangementShelf} from './arrangement-shelf.js';
import {parseProfileSettingsId} from './profile-settings.js';
import {parseOverlaySettingsId} from './overlay-settings.js';
import {parseEvidenceScaleSettingsId} from './evidence-scale-settings.js';
const rows=[
 ['history','history','Recorded action filters',['Filter recorded actions','Filter recorded actors','Clear History filters']],
 ['appearance','workspace-menu','Theme and motion',['Theme','Reduced motion']],
 ['layers','collection','Add UCSC track',['Each saved overlay toggle','Add UCSC track','Add UCSC data track','Evidence sources and coverage disclosure','Retry enabled evidence','Stop evidence retrieval','Resume retrieval for source','Retry this source','Observed density summary','Tile coverage and recovery','Original source record inspector','Source metadata and completeness','Signal scale minimum','Signal scale maximum','Lock scale','Automatic scale','Shared scales disclosure','Each comparable source selection','Shared scale minimum','Shared scale maximum','Lock shared scale','Release shared scale']],
 ['motifs','automatic','Automatic motifs',['Automatic motifs','Motif collection','Motif background','Custom background A / C / G / T','Global profile log2-odds threshold','Profile collection import disclosure','Profile collection file','JASPAR collection disclosure','Retry JASPAR collection','Find JASPAR profiles','Each profile selection','Restore core preset','Clear profile selection','Previous profiles','Next profiles']],
 ['orfs','automatic','ORF candidates',['ORF candidates','Genetic code (chosen default)','Initiation policy','Strands','Reading frames','Interpret supplied template as circular (explicit choice)','Partial candidates','Minimum ORF bases']],
 ['guides','automatic','Local guide candidates',['Local guide candidates','Nuclease preset','PAM pattern','PAM position','Guide length']],
 ['primers','automatic','Primer geometry around exact selection',['Primer geometry around exact selection','Primer template','Primer length']],
 ['transcript','automatic','Preferred transcript',['Preferred transcript','Imported variant sample']],
 ['layout','layout-arrangement','Properties width (pixels)',['Properties width (pixels)','Tool panel width (pixels)','Tool shelf density','Each shelf item Earlier / Later','Reset this layout\'s arrangement']],
 ['navigation','scene-controls','Scene navigation controls',['Bases','Helix','Sequence overview','Gene','Chromosome','Genome','Rotate DNA','2D tracks','Pan left/right','Zoom in/out','Head-on view','Retry chromosome metadata','Metadata details','Navigation input profile','Scroll direction']],
 ['status','workspace-status','Workspace save status',['Pause/resume syncing','Retry pending saves','Review rejected saves']]
];
const leafRows=[
 ['history.action-filter','Recorded action family filter','history recorded actions event family filter','history'],
 ['history.actor-filter','Recorded actor filter','history recorded actors people identity filter','history'],
 ['history.clear-filters','Clear History filters','history clear reset filters all recorded actions actors','history'],
 ['appearance.theme','Theme control','appearance theme dark light','appearance'],
 ['appearance.motion','Reduced motion control','appearance reduced motion animation','appearance'],
 ...[['bases','Bases'],['helix','Helix'],['sequence','Sequence overview'],['gene','Gene'],['chromosome','Chromosome'],['genome','Genome']].map(([key,label])=>[`navigation.scale.${key}`,`${label} representation control`,`navigation scale detail ${label.toLowerCase()}`,'navigation']),
 ...[['input-profile','Navigation input profile'],['scroll-direction','Scroll direction'],['rotation','Rotate DNA'],['tracks','2D tracks visibility'],['pan-left','Pan left'],['pan-right','Pan right'],['zoom-in','Zoom in'],['zoom-out','Zoom out'],['head-on','Head-on view'],['metadata.retry','Retry chromosome metadata'],['metadata.details','Chromosome metadata details']].map(([key,label])=>[`navigation.${key}`,label,`navigation camera tracks chromosome metadata ${key}`,'navigation']),
 ...[['sync','Pause/resume syncing control'],['retry','Retry pending saves control'],['review','Review rejected saves control']].map(([key,label])=>[`status.${key}`,label,`status save synchronization recovery ${key}`,'status']),
 ['motifs.profile-file','Profile collection file','motif profile collection import json file','motifs','profile-import'],
 ['automatic.pause','Pause local refresh control','automatic global pause refresh','automatic'],
 ['automatic.run','Local refresh Run now control','automatic global run once refresh','automatic'],
 ...['motifs','orfs','guides','primers','transcripts'].flatMap(layer=>[['pause',`${layer} Pause/Resume control`],['run',`${layer} Run now control`],['why',`Why this ${layer} result`]].map(([action,label])=>[`automatic.${layer}.${action}`,label,`automatic ${layer} ${action} refresh why result`,'automatic','layer-controls'])),
 ...[['query','Find JASPAR profiles'],['preset','Restore JASPAR core preset control'],['clear','Clear JASPAR profile selection control'],['previous','Previous JASPAR profiles control'],['next','Next JASPAR profiles control'],['retry','Retry JASPAR collection control']].map(([action,label])=>[`jaspar.${action}`,label,`jaspar catalog regulatory profiles ${action}`,'jaspar','jaspar']),
 ['motifs.collection','Motif collection','collection model bank','motifs'],
 ['motifs.background','Motif background','background uniform custom probabilities','motifs'],
 ...['A','C','G','T'].map(base=>[`motifs.background.${base.toLowerCase()}`,`Motif background ${base}`,`background ${base.toLowerCase()} probability custom`,'motifs','custom-background']),
 ['motifs.threshold','Global profile log2-odds threshold','motif score threshold log2 odds','motifs'],
 ['orfs.code','ORF genetic code','orf genetic code ncbi translation table','orfs','orfs'],
 ['orfs.initiation','ORF initiation policy','orf initiation start atg table','orfs','orfs'],
 ['orfs.strands','ORF strands','orf forward reverse both strands','orfs','orfs'],
 ['orfs.frames','ORF reading frames','orf frames reading','orfs','orfs'],
 ['orfs.circular','Circular ORF template','orf circular template origin','orfs','orfs'],
 ['orfs.partial','Partial ORF candidates','orf partial truncated complete stop policy','orfs','orfs'],
 ['orfs.minimum','Minimum ORF bases','orf minimum length bases','orfs','orfs'],
 ['guides.nuclease','Guide nuclease preset','guide nuclease pam preset','guides','guides'],
 ['guides.pam','Guide PAM pattern','guide pam pattern geometry','guides','guides'],
 ['guides.pam-side','Guide PAM position','guide pam position side 3prime 5prime','guides','guides'],
 ['guides.length','Guide length','guide length bases','guides','guides'],
 ['primers.template','Primer template','primer genomic spliced transcript template','primers','primers'],
 ['primers.length','Primer length','primer length bases','primers','primers'],
 ['transcript.preferred','Preferred transcript','transcript isoform preference protein handoff','transcript','transcripts'],
 ['transcript.variant-sample','Imported variant sample','variant vcf sample interpretation transcript','transcript','variant-samples'],
 ['layout.properties-width','Properties width','layout inspector properties width pixels','layout'],
 ['layout.tools-width','Tool panel width','layout tools width pixels','layout'],
 ['layout.density','Tool shelf density','layout shelf density compact comfortable','layout'],
 ['layout.reset','Reset this layout arrangement','layout reset arrangement local','layout'],
 ...arrangementShelf.flatMap(item=>[
  ...['earlier','later'].map(direction=>[`layout.shelf.${item.id}.${direction}`,`Move ${item.label} ${direction}`,`layout shelf reorder ${item.label.toLowerCase()} ${direction}`,'layout']),
  [`layout.shelf.${item.id}.pinned`,`Keep ${item.label} in tool shelf`,`layout shelf pin visibility ${item.label.toLowerCase()}`,'layout']
 ])
];
export const workspaceSettingsLeaves=Object.freeze(leafRows.map(([name,label,keywords,group,prerequisite=null])=>{
 const id=`settings.${name}`,panel=group==='history'?'history':group==='appearance'?'workspace-menu':group==='layout'?'layout-arrangement':group==='navigation'?'scene-controls':group==='status'?'workspace-status':'automatic';
 const persistence=name==='motifs.profile-file'?'Explicit import only; arrival preserves the current profile collection':name.endsWith('.why')?'Existing private owner/layout result disclosure':name==='automatic.run'||name.match(/^automatic\..+\.run$/)?'One explicit local computation; arrival does not run':name.startsWith('jaspar.')?(['jaspar.query','jaspar.previous','jaspar.next'].includes(name)?'Existing private owner/layout catalog query/page':name==='jaspar.retry'?'Current verified-library controller attempt; explicit failed-state retry only':'Existing browser-local selected profile IDs'):group==='layout'?'Existing private named-layout preferences':group==='transcript'?'Existing workspace transcript/sample preference':'Existing browser-local automatic preferences: biolens:automatic-local:v1';
return Object.freeze({id,label,category:'Settings',keywords:Object.freeze(keywords.split(' ')),group:`settings.${group}`,panel,control:label,prerequisite,permission:'inspect-settings',scope:group==='history'?'Current verified actor/session/workspace private History presentation':group==='appearance'?'Current private named layout appearance':group==='layout'?'Current local layout arrangement':group==='navigation'?'Current source/view and committed camera/metadata owner':group==='status'?'Current actor/workspace save and synchronization authority':'Settings for the named working/reference automatic-analysis sequence',persistence:group==='history'?'Private mounted History filter choices; arrival does not change filters or replay revision':group==='appearance'?'Existing private named-layout presentation preferences; arrival does not toggle':group==='navigation'?'Focus only; explicit original control performs view/presentation/metadata action':group==='status'?'Focus only; explicit original recovery/sync control retains its guarded action':persistence,studioRoute:`Command search > ${label}`,immersiveRoute:`Menu > Command search > ${label}`,focusOwner:'Explicit request in committed actor/workspace/history/session lifetime',pointer:'Open and focus only; no implicit value change',keyboard:'Native field behavior after one-shot focus',sideEffect:'focus-existing-control',destination:id,focusTarget:id});
}));
export const workspaceSettingsDestinations=Object.freeze([...rows.map(([name,panel,control,controls])=>Object.freeze({id:`settings.${name}`,panel,control,controls:Object.freeze(controls)})),...workspaceSettingsLeaves]);
export const settingsPrerequisiteIds=prerequisite=>workspaceSettingsLeaves.filter(row=>row.prerequisite===prerequisite).map(row=>row.id);
export function settingsDestinationPanel(id){return parseProfileSettingsId(id)?'automatic':parseOverlaySettingsId(id)||parseEvidenceScaleSettingsId(id)?'collection':workspaceSettingsDestinations.find(row=>row.id===id)?.panel||null;}
// Fixed refresh/profile/JASPAR controls stay in their real surface. Dynamic
// evidence/profile rows, frozen exports, navigation and combined appearance
// remain separate inventory/implementation work; 72 leaves are not full parity.
