/** Existing controls only. Inventory is not a claim of native focus/parity. */
const rows=[
 ['layers','collection','Add UCSC track',['Each saved overlay toggle','Add UCSC track','Add UCSC data track','Evidence sources and coverage disclosure','Retry enabled evidence','Stop evidence retrieval','Resume retrieval for source','Retry this source','Observed density summary','Tile coverage and recovery','Original source record inspector','Source metadata and completeness','Signal scale minimum','Signal scale maximum','Lock scale','Automatic scale','Shared scales disclosure','Each comparable source selection','Shared scale minimum','Shared scale maximum','Lock shared scale','Release shared scale']],
 ['motifs','automatic','Automatic motifs',['Automatic motifs','Motif collection','Motif background','Custom background A / C / G / T','Global profile log2-odds threshold','Profile collection import disclosure','Profile collection file','JASPAR collection disclosure','Retry JASPAR collection','Find JASPAR profiles','Each profile selection','Restore core preset','Clear profile selection','Previous profiles','Next profiles']],
 ['orfs','automatic','ORF candidates',['ORF candidates','Genetic code (chosen default)','Initiation policy','Strands','Reading frames','Interpret supplied template as circular (explicit choice)','Partial candidates','Minimum ORF bases']],
 ['guides','automatic','Local guide candidates',['Local guide candidates','Nuclease preset','PAM pattern','PAM position','Guide length']],
 ['primers','automatic','Primer geometry around exact selection',['Primer geometry around exact selection','Primer template','Primer length']],
 ['transcript','automatic','Preferred transcript',['Preferred transcript','Imported variant sample']],
 ['layout','layout-arrangement','Properties width (pixels)',['Properties width (pixels)','Tool panel width (pixels)','Tool shelf density','Each shelf item Earlier / Later','Reset this layout\'s arrangement']]
];
export const workspaceSettingsDestinations=Object.freeze(rows.map(([name,panel,control,controls])=>Object.freeze({id:`settings.${name}`,panel,control,controls:Object.freeze(controls)})));
export function settingsDestinationPanel(id){return workspaceSettingsDestinations.find(row=>row.id===id)?.panel||null;}
// Associated controls stay in their real surface: global Pause/Run, per-layer
// Pause/Resume/Run/Why, frozen exports and collection recovery. Navigation
// profile and combined appearance are not implemented by this slice.
