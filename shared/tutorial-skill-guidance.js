/** Pure presentation only. The original step body is never replaced: the UI
 * shows it as an optional disclosure outside the step's live announcement.
 * Beginner remains unchanged; intermediate opens details, advanced scans a
 * concise lead. Safety-critical limitations stay visible in each lead.
 * Keys are existing stable goal-step IDs, never combined-guide positions. */
const guidance=Object.freeze({
 'explore-1':Object.freeze({
  intermediate:'Compare tracks only after checking that their assemblies, units and coverage describe the same question. A visible interval can be annotation rather than a measurement; use the source details to decide what a comparison means. Missing coverage is not zero.',
  advanced:'Check assembly, source/version, units, coverage, aggregation and freshness. Annotation is not necessarily a measurement; missing coverage is not zero. Distinct co-located records can be valid.',
 }),
 'annotate-1':Object.freeze({
  intermediate:'Choose the coordinate contract before drawing: Annotate > Locus sketch is attached to working DNA; View sketch (camera attached) belongs to the original view, not a base interval. Pins mark boundaries and highlights cover bases. Escape cancels preparation, not an issued save. Reconcile uncertain saves through the original operation; do not create a duplicate.',
  advanced:'Check anchor domain, extent and strand: locus sketch is not view ink. Escape does not cancel issued saves. Reconcile the original operation when uncertain; do not create a duplicate.',
 }),
 'edit-1':Object.freeze({
  intermediate:'A selected range is replaced; a zero-length boundary inserts text. With the viewport focused on an exact editable working target, typing DNA opens its editor and preserves the first character. Review long or clipped full-target previews before applying. Reference browsing is not an editable target. Missing CDS context remains unresolved; splice overlap does not predict a spliced product.',
  advanced:'Verify working target, strand and full replacement preview. Boundary inserts; range replaces. Missing CDS stays unresolved; splice overlap alone does not predict a spliced product. Do not infer an edit from reference previews, disjoint targets or unresolved drafts.',
 }),
 'variants-1':Object.freeze({
  intermediate:'Choose the question before the tool: a reference-group classifier and a comparison with a declared frequency panel answer different questions. Confirm sample, assembly and compatible markers; reference DNA is not a personal genotype. Classifier confidence and relative likelihood are not ancestry proportions or genealogy. Preparing recognized input is not execution; review it before Run optimization.',
  advanced:'Verify sample/build/markers, missing calls and model/panel provenance. Reference DNA is not a personal genotype. Classifier confidence and relative likelihood are not ancestry proportions or genealogy. Review recognized input; Run optimization explicitly.',
 }),
 'design-1':Object.freeze({
  intermediate:'Check whether the selected interval, template and flanks match the experiment you intend. Guide PAM configuration and primer template are explicit choices, not conclusions from the gene. Local candidates do not establish genome-wide specificity, and primer geometry is not experimental validation. Candidate preparation and an explicit optimization run are separate operations.',
  advanced:'Check target/template, PAM/orientation, flanks and search caps. Local candidates do not establish genome-wide specificity; primer geometry is not experimental validation. Review configured input before an explicit optimization run.',
 }),
 'proteins-1':Object.freeze({
  intermediate:'Distinguish an existing reference structure from a new prediction request. A gene name alone does not verify an accession; a related structure does not establish the structure of your edited protein. Missing CDS context remains unresolved. Inspect residue correspondence and applicability, then review provider and explicit sequence-transmission consent before any job submission.',
  advanced:'Verify CDS/code, accession and residue correspondence; missing CDS stays unresolved. Reference or related structures do not establish edited-protein identity. Keep lookup separate from prediction; review provider and explicit transmission consent before submission.',
 }),
 'research-0':Object.freeze({
  intermediate:'Identify which fields came from an import, which remain linked to the workspace and which you supplied yourself. A manual override should remain pinned when the selection changes. Simulation examples help explain the input schema but are not measured data from the selected locus.',
  advanced:'Audit input ownership, assumptions, units and immutable run identity. Simulations are not measured data. Imported or pinned overrides are deliberate. Input edits do not revise an executed run or authorize submission; export the recorded run.',
 }),
 'pretrained-0':Object.freeze({
  intermediate:'Use the playground for an existing model and the separate training section only when you actually want to train. Review chat or completion mode and prompt before the explicit run. Server-side weight download and compute follow that run, not reading or applying this tutorial. Text-model output is not DNA-design validation.',
  advanced:'Select pretrained chat versus base completion, model and prompt; training is not required. Run explicitly on the server and review download/runtime limits. Text-model output is not DNA-design validation; tutorial setup executes nothing.',
 }),
});

export const TUTORIAL_SKILL_STEP_IDS=Object.freeze(Object.keys(guidance));

export function selectTutorialGuidance(stepId,level){
 if(!['intermediate','advanced'].includes(level)||!Object.hasOwn(guidance,stepId))return null;
 return Object.freeze({lead:guidance[stepId][level],detailsOpen:level==='intermediate'});
}
