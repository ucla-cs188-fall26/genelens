export function benchmarkOrientation(env={}) {
  const value=env.BIOLENS_BENCHMARK_STRAND??'forward';
  if(!['forward','reverse'].includes(value))throw Error('BIOLENS_BENCHMARK_STRAND must be forward or reverse');
  return {name:value,strand:value==='reverse'?'-':'+'};
}
export function benchmarkOrientationLabel(report){return report?.orientation?.name??'legacy-unspecified';}
export function benchmarkPanDelta(index,orientation){return (index%2?10:-10)*(orientation.strand==='-'?-1:1);}
export function benchmarkOrientationFailures(report){
  if(!Object.hasOwn(report||{},'orientation'))return [];
  const o=report.orientation;
  if(!o||!['forward','reverse'].includes(o.name)||o.strand!==(o.name==='reverse'?'-':'+'))return ['Invalid declared benchmark orientation.'];
  const edits=(report.operations||[]).filter(op=>['edit','keyboard-substitution'].includes(op.kind));
  if(!edits.length||edits.some(op=>op.editTarget?.strand!==o.strand||!Number.isInteger(op.editTarget?.start)||op.editTarget.start<0||op.editTarget.end!==op.editTarget.start+1||! /^[ACGT]$/.test(op.editTarget.sequence)))return ['Declared orientation requires exact canonical edit targets with matching strand.'];
  return [];
}
